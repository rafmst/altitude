package api

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"altitude/backend/internal/store"
)

func TestPasswords(t *testing.T) {
	hash := hashPassword("test-password-123")
	if !verifyPassword("test-password-123", hash) || verifyPassword("wrong", hash) {
		t.Fatal("Argon2id verification failed")
	}
	for _, invalid := range []string{"", "$argon2id$v=19$m=4294967295,t=4,p=1$c2FsdA$aGFzaA", "$argon2id$v=19$m=65536,t=0,p=1$c2FsdA$aGFzaA"} {
		if verifyPassword("password", invalid) {
			t.Fatal("accepted invalid hash")
		}
	}
}
func testAPI(t *testing.T) (*store.Store, http.Handler) {
	t.Helper()
	connection := os.Getenv("TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("set TEST_DATABASE_URL for PostgreSQL integration tests")
	}
	ctx := context.Background()
	admin, err := store.Open(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	schema := fmt.Sprintf("api_test_%d", time.Now().UnixNano())
	if _, err = admin.DB.Exec("CREATE SCHEMA " + schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { admin.DB.Exec("DROP SCHEMA " + schema + " CASCADE"); admin.Close() })
	parsed, err := url.Parse(connection)
	if err != nil {
		t.Fatal(err)
	}
	query := parsed.Query()
	query.Set("search_path", schema)
	parsed.RawQuery = query.Encode()
	s, err := store.Open(ctx, parsed.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.Close)
	// Startup migrations must also be safe when two instances start together.
	migrations := make(chan error, 2)
	for i := 0; i < 2; i++ {
		go func() { migrations <- store.Migrate(ctx, s.DB.DB) }()
	}
	for i := 0; i < 2; i++ {
		if err = <-migrations; err != nil {
			t.Fatal(err)
		}
	}
	if err = store.Migrate(ctx, s.DB.DB); err != nil {
		t.Fatal("repeat migration", err)
	}
	t.Setenv("COOKIE_SECURE", "0")
	return s, New(s.DB)
}
func call(h http.Handler, method, path, token, cookie string, body any) *httptest.ResponseRecorder {
	var data []byte
	if body != nil {
		data, _ = json.Marshal(body)
	}
	r := httptest.NewRequest(method, "/api/"+path, bytes.NewReader(data))
	r.RemoteAddr = "127.0.0.1:12345"
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	if cookie != "" {
		r.AddCookie(&http.Cookie{Name: "height_refresh", Value: cookie})
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}
func expect(t *testing.T, w *httptest.ResponseRecorder, status int) object {
	t.Helper()
	if w.Code != status {
		t.Fatalf("expected %d, got %d: %s", status, w.Code, w.Body.String())
	}
	out := object{}
	if status != 204 {
		if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
			t.Fatal(err)
		}
	}
	return out
}
func register(t *testing.T, h http.Handler, email string) (string, string) {
	t.Helper()
	w := call(h, "POST", "auth/register", "", "", object{"name": "Test", "email": email, "password": "test-password-123", "confirm_password": "test-password-123"})
	body := expect(t, w, 200)
	return body["access_token"].(string), w.Result().Cookies()[0].Value
}
func TestConcurrentRefreshRevokesFamily(t *testing.T) {
	s, h := testAPI(t)
	token, cookie := register(t, h, "refresh@example.com")
	var group sync.WaitGroup
	results := make(chan *httptest.ResponseRecorder, 2)
	for i := 0; i < 2; i++ {
		group.Add(1)
		go func() { defer group.Done(); results <- call(h, "POST", "auth/refresh", "", cookie, object{}) }()
	}
	group.Wait()
	close(results)
	statuses := map[int]int{}
	for result := range results {
		statuses[result.Code]++
	}
	if statuses[200] != 1 || statuses[401] != 1 {
		t.Fatalf("refresh outcomes: %v", statuses)
	}
	expect(t, call(h, "GET", "workspace", token, "", nil), 401)
	var count int
	if err := s.DB.Get(&count, "SELECT COUNT(*) FROM tokens"); err != nil || count != 0 {
		t.Fatalf("replay must revoke all family tokens: %d %v", count, err)
	}
}
func TestRollbackAndValidation(t *testing.T) {
	s, h := testAPI(t)
	token, _ := register(t, h, "rollback@example.com")
	ws := expect(t, call(h, "POST", "workspaces", token, "", object{"name": "Home"}), 201)
	list := expect(t, call(h, "POST", "lists", token, "", object{"name": "List"}), 201)
	task := expect(t, call(h, "POST", "tasks", token, "", object{"list_id": list["id"], "title": "Task", "due_date": "2026-12-01"}), 201)
	// A database failure during cascading deletion must leave every child intact.
	_, err := s.DB.Exec(`CREATE FUNCTION reject_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test rollback'; END $$; CREATE TRIGGER reject_delete BEFORE DELETE ON workspaces FOR EACH ROW EXECUTE FUNCTION reject_delete()`)
	if err != nil {
		t.Fatal(err)
	}
	expect(t, call(h, "DELETE", fmt.Sprintf("workspaces/%.0f", ws["id"]), token, "", object{"confirmation_name": "Home"}), 503)
	expect(t, call(h, "GET", fmt.Sprintf("tasks/%.0f", task["id"]), token, "", nil), 200)
	if _, err = s.DB.Exec("DROP TRIGGER reject_delete ON workspaces"); err != nil {
		t.Fatal(err)
	}
	expect(t, call(h, "POST", "tasks/reorder", token, "", object{"list_id": list["id"], "ids": []any{}, "status": "Done", "moved_id": task["id"]}), 422)
	expect(t, call(h, "POST", "tasks/reorder", token, "", object{"list_id": list["id"], "ids": []any{}}), 409)
	expect(t, call(h, "GET", fmt.Sprintf("tasks/%.0f", task["id"]), token, "", nil), 200)
	for _, raw := range []string{`null`, `[]`, `{"name":1} {}`, `{`} {
		r := httptest.NewRequest("POST", "/api/workspaces", strings.NewReader(raw))
		r.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		expect(t, w, 400)
	}
	r := httptest.NewRequest("POST", "/api/workspaces", strings.NewReader(strings.Repeat("x", 65537)))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	expect(t, w, 413)
	r = httptest.NewRequest("OPTIONS", "/api/workspace", nil)
	r.Header.Set("Origin", "https://evil.example")
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	expect(t, w, 403)
}
func TestConcurrentAppendsAndThrottle(t *testing.T) {
	s, h := testAPI(t)
	token, _ := register(t, h, "append@example.com")
	expect(t, call(h, "POST", "workspaces", token, "", object{"name": "Home"}), 201)
	var group sync.WaitGroup
	results := make(chan *httptest.ResponseRecorder, 24)
	for i := 0; i < 12; i++ {
		group.Add(1)
		go func(i int) {
			defer group.Done()
			results <- call(h, "POST", "lists", token, "", object{"name": fmt.Sprintf("List %d", i)})
		}(i)
	}
	group.Wait()
	close(results)
	for w := range results {
		expect(t, w, 201)
	}
	var distinct int
	if err := s.DB.Get(&distinct, "SELECT COUNT(DISTINCT position) FROM lists"); err != nil || distinct != 12 {
		t.Fatalf("append positions: %d %v", distinct, err)
	}
	if _, err := s.DB.Exec("DELETE FROM auth_attempts"); err != nil {
		t.Fatal(err)
	}
	results = make(chan *httptest.ResponseRecorder, 24)
	for i := 0; i < 24; i++ {
		group.Add(1)
		go func() {
			defer group.Done()
			results <- call(h, "POST", "auth/login", "", "", object{"email": "invalid", "password": "short"})
		}()
	}
	group.Wait()
	close(results)
	statuses := map[int]int{}
	for w := range results {
		statuses[w.Code]++
	}
	if statuses[422] != 20 || statuses[429] != 4 {
		t.Fatalf("throttle outcomes: %v", statuses)
	}
}

func TestLogoutRacingRefresh(t *testing.T) {
	s, h := testAPI(t)
	_, cookie := register(t, h, "logout-race@example.com")
	var group sync.WaitGroup
	results := make(chan *httptest.ResponseRecorder, 2)
	group.Add(2)
	go func() { defer group.Done(); results <- call(h, "POST", "auth/refresh", "", cookie, object{}) }()
	go func() { defer group.Done(); results <- call(h, "POST", "auth/logout", "", cookie, object{}) }()
	group.Wait()
	close(results)
	for w := range results {
		if w.Code != 200 && w.Code != 204 && w.Code != 401 {
			t.Fatalf("unexpected result: %d %s", w.Code, w.Body.String())
		}
	}
	var count int
	if err := s.DB.Get(&count, "SELECT COUNT(*) FROM tokens"); err != nil || count != 0 {
		t.Fatalf("logout must revoke the entire family: %d %v", count, err)
	}
}

func TestSameOrigin(t *testing.T) {
	for _, test := range []struct {
		origin, host string
		allowed      bool
	}{
		{"https://umbrel.local:8788", "umbrel.local:8788", true},
		{"http://192.168.68.150:8788", "192.168.68.150:8788", true},
		{"https://UMBREL.local:8788", "umbrel.local:8788", true},
		{"https://evil.example", "umbrel.local:8788", false},
		{"https://umbrel.local:8788.evil.example", "umbrel.local:8788", false},
		{"https://umbrel.local", "umbrel.local:8788", false},
		{"https://user@umbrel.local:8788", "umbrel.local:8788", false},
		{"https://umbrel.local:8788/path", "umbrel.local:8788", false},
		{"https://umbrel.local:8788?x=1", "umbrel.local:8788", false},
		{"https://umbrel.local:8788?", "umbrel.local:8788", false},
		{"https://umbrel.local:8788#fragment", "umbrel.local:8788", false},
		{"tauri://umbrel.local:8788", "umbrel.local:8788", false},
		{"null", "umbrel.local:8788", false},
		{"", "", false},
	} {
		if got := sameOrigin(test.origin, test.host); got != test.allowed {
			t.Errorf("sameOrigin(%q, %q) = %v, want %v", test.origin, test.host, got, test.allowed)
		}
	}
}

func TestSameOriginRequiresOptIn(t *testing.T) {
	t.Setenv("ALLOWED_ORIGINS", "https://explicit.example")
	for _, mode := range []string{"", "1"} {
		t.Setenv("ALLOW_SAME_ORIGIN", mode)
		req := httptest.NewRequest(http.MethodOptions, "http://umbrel.local:8788/api/health", nil)
		req.Header.Set("Origin", "https://umbrel.local:8788")
		recorder := httptest.NewRecorder()
		New(nil).ServeHTTP(recorder, req)
		expected := http.StatusForbidden
		if mode == "1" {
			expected = http.StatusNoContent
		}
		if recorder.Code != expected {
			t.Fatalf("mode %q: got %d, want %d", mode, recorder.Code, expected)
		}
	}
}

func TestSubtasks(t *testing.T) {
	_, h := testAPI(t)
	token, _ := register(t, h, "subtasks@example.com")
	expect(t, call(h, "POST", "workspaces", token, "", object{"name": "Home"}), 201)
	list := expect(t, call(h, "POST", "lists", token, "", object{"name": "List"}), 201)
	other := expect(t, call(h, "POST", "lists", token, "", object{"name": "Other"}), 201)
	parent := expect(t, call(h, "POST", "tasks", token, "", object{"list_id": list["id"], "title": "Parent"}), 201)
	child := expect(t, call(h, "POST", "tasks", token, "", object{"list_id": list["id"], "parent_id": parent["id"], "title": "Child"}), 201)
	expect(t, call(h, "POST", "tasks", token, "", object{"list_id": list["id"], "parent_id": child["id"], "title": "Grandchild"}), 422)
	expect(t, call(h, "POST", "tasks", token, "", object{"list_id": other["id"], "parent_id": parent["id"], "title": "Wrong list"}), 422)
	expect(t, call(h, "PATCH", fmt.Sprintf("tasks/%.0f", parent["id"]), token, "", object{"parent_id": parent["id"]}), 422)
	expect(t, call(h, "DELETE", fmt.Sprintf("tasks/%.0f", parent["id"]), token, "", nil), 204)
	expect(t, call(h, "GET", fmt.Sprintf("tasks/%.0f", child["id"]), token, "", nil), 404)
}

func TestListViewSettingsPersistAcrossSessions(t *testing.T) {
	_, h := testAPI(t)
	email := "list-settings@example.com"
	token, _ := register(t, h, email)
	expect(t, call(h, "POST", "workspaces", token, "", object{"name": "Home"}), 201)
	first := expect(t, call(h, "POST", "lists", token, "", object{"name": "First"}), 201)
	expect(t, call(h, "POST", "lists", token, "", object{"name": "Second"}), 201)
	path := fmt.Sprintf("lists/%.0f", first["id"])
	settings := object{"view_mode": "board", "status_filter": "open", "task_sort": "priority", "sort_descending": true}
	expect(t, call(h, "PATCH", path, token, "", settings), 200)
	expect(t, call(h, "PATCH", path, token, "", object{"description": "Updated"}), 200)
	expect(t, call(h, "PATCH", path, token, "", object{"view_mode": "invalid"}), 422)

	login := expect(t, call(h, "POST", "auth/login", "", "", object{"email": email, "password": "test-password-123"}), 200)
	otherToken := login["access_token"].(string)
	workspace := expect(t, call(h, "GET", "workspace", otherToken, "", nil), 200)
	lists := workspace["lists"].([]any)
	saved := lists[0].(map[string]any)
	for field, value := range settings {
		if saved[field] != value {
			t.Errorf("%s: got %v, want %v", field, saved[field], value)
		}
	}
	defaults := lists[1].(map[string]any)
	if defaults["view_mode"] != "list" || defaults["status_filter"] != "all" ||
		defaults["task_sort"] != "custom" || defaults["sort_descending"] != false {
		t.Fatal("updating one list changed another list's settings")
	}

	task := expect(t, call(h, "POST", "tasks", otherToken, "", object{"list_id": first["id"], "title": "Task"}), 201)
	expect(t, call(h, "POST", "tasks/reorder", otherToken, "", object{"list_id": first["id"], "ids": []any{task["id"]}}), 204)
	reordered := expect(t, call(h, "GET", path, token, "", nil), 200)
	if reordered["task_sort"] != "custom" || reordered["sort_descending"] != false ||
		reordered["view_mode"] != "board" || reordered["status_filter"] != "open" {
		t.Fatal("reordering should reset only the list's sort settings")
	}
}
