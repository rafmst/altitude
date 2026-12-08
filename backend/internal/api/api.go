package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jmoiron/sqlx"
)

type object = map[string]any
type failure struct {
	status  int
	message string
}

func fail(status int, message string) { panic(failure{status, message}) }
func must(err error) {
	if err != nil {
		panic(err)
	}
}

type queryer interface {
	sqlx.QueryerContext
	sqlx.ExecerContext
	QueryxContext(context.Context, string, ...any) (*sqlx.Rows, error)
}
type request struct {
	db                 queryer
	ctx                context.Context
	r                  *http.Request
	w                  http.ResponseWriter
	user, workspace    int64
	sendInvitation     invitationSender
	queuePasswordReset func(string) bool
	androidPushEnabled bool
	body               object
}
type response struct {
	value  any
	status int
}

func New(db *sqlx.DB) http.Handler {
	return newHandler(db, sendWorkspaceInvitation, sendPasswordResetEmail)
}

func newHandler(db *sqlx.DB, sendInvitation invitationSender, sendReset resetSender) http.Handler {
	queueReset := passwordResetQueue(db, sendReset)
	androidPushEnabled := os.Getenv("FCM_CREDENTIALS_FILE") != ""
	router := chi.NewRouter()
	router.Use(middleware.RequestID, middleware.Recoverer)
	handler := func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		defer func() {
			if p := recover(); p != nil {
				switch e := p.(type) {
				case failure:
					write(w, response{object{"error": e.message}, e.status})
				default:
					slog.Error("request failed", "error", p, "request_id", middleware.GetReqID(r.Context()))
					write(w, response{object{"error": "The database is unavailable or the operation could not be completed."}, 503})
				}
			}
		}()
		origin := r.Header.Get("Origin")
		if origin != "" {
			allowed := os.Getenv("ALLOWED_ORIGINS")
			if allowed == "" {
				allowed = "http://localhost:5173,http://127.0.0.1:5173,http://tauri.localhost,tauri://localhost"
			}
			if !contains(strings.Split(allowed, ","), origin) &&
				!(os.Getenv("ALLOW_SAME_ORIGIN") == "1" && sameOrigin(origin, r.Host)) {
				fail(403, "Origin not allowed.")
			}
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
			w.Header().Set("Vary", "Origin")
		}
		if r.Method == "OPTIONS" {
			w.WriteHeader(204)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
		defer cancel()
		q := &request{db: db, ctx: ctx, r: r, w: w, body: object{}, sendInvitation: sendInvitation, queuePasswordReset: queueReset, androidPushEnabled: androidPushEnabled}
		if r.Method == "POST" || r.Method == "PATCH" || r.Method == "DELETE" {
			raw, err := io.ReadAll(io.LimitReader(r.Body, 65537))
			must(err)
			if len(raw) > 65536 {
				fail(413, "Request too large.")
			}
			if len(raw) > 0 {
				dec := json.NewDecoder(strings.NewReader(string(raw)))
				dec.UseNumber()
				if err = dec.Decode(&q.body); err != nil || q.body == nil {
					fail(400, "Expected a JSON object.")
				}
				if dec.Decode(new(any)) != io.EOF {
					fail(400, "Invalid JSON body.")
				}
			}
		}
		write(w, q.dispatch(strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/"), "/")))
	}
	router.HandleFunc("/api/*", handler)
	return router
}

// sameOrigin supports TLS-terminating proxies that preserve the browser Host.
// It is opt-in; forwarded headers never decide which host is trusted.
func sameOrigin(origin, host string) bool {
	parsed, err := url.Parse(origin)
	return err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") &&
		parsed.Host != "" && strings.EqualFold(parsed.Host, host) && parsed.User == nil &&
		parsed.Path == "" && parsed.RawQuery == "" && !parsed.ForceQuery && parsed.Fragment == "" &&
		origin == parsed.Scheme+"://"+parsed.Host &&
		!strings.ContainsAny(origin, "\r\n")
}

func write(w http.ResponseWriter, res response) {
	if res.status == 0 {
		res.status = 200
	}
	if res.status == 204 {
		w.WriteHeader(204)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(res.status)
	_ = json.NewEncoder(w).Encode(res.value)
}
func (q *request) rows(query string, args ...any) []object {
	rows, err := q.db.QueryxContext(q.ctx, sqlx.Rebind(sqlx.DOLLAR, query), args...)
	must(err)
	defer rows.Close()
	out := []object{}
	for rows.Next() {
		row := object{}
		must(rows.MapScan(row))
		for k, v := range row {
			switch val := v.(type) {
			case []byte:
				row[k] = string(val)
			case time.Time:
				row[k] = val.Format("2006-01-02")
			}
		}
		out = append(out, row)
	}
	must(rows.Err())
	return out
}
func (q *request) one(query string, args ...any) object {
	rows := q.rows(query, args...)
	if len(rows) == 0 {
		return nil
	}
	return rows[0]
}
func (q *request) exec(query string, args ...any) int64 {
	res, err := q.db.ExecContext(q.ctx, sqlx.Rebind(sqlx.DOLLAR, query), args...)
	must(err)
	n, err := res.RowsAffected()
	must(err)
	return n
}
func (q *request) transaction(fn func() response) response {
	db, ok := q.db.(*sqlx.DB)
	if !ok {
		panic("nested transaction")
	}
	tx, err := db.BeginTxx(q.ctx, &sql.TxOptions{})
	must(err)
	defer tx.Rollback()
	q.db = tx
	defer func() { q.db = db }()
	result := fn()
	must(tx.Commit())
	return result
}
func number(v any) int64 {
	switch n := v.(type) {
	case int64:
		return n
	case int:
		return int64(n)
	case json.Number:
		i, err := n.Int64()
		if err == nil {
			return i
		}
	}
	return 0
}
func integer(v object, key string) int64 {
	i := number(v[key])
	if i < 1 {
		fail(422, "Invalid "+key+".")
	}
	return i
}
func text(v object, key string, max int, required bool) string {
	value, ok := v[key]
	if !ok || value == nil {
		value = ""
	}
	s, ok := value.(string)
	if !ok || !utf8.ValidString(s) || utf8.RuneCountInString(s) > max || (required && strings.TrimSpace(s) == "") {
		fail(422, "Invalid "+key+".")
	}
	if required {
		return strings.TrimSpace(s)
	}
	return s
}
func contains(values []string, s string) bool {
	for _, v := range values {
		if v == s {
			return true
		}
	}
	return false
}
func defaults(v object, key string, value any) any {
	if v[key] == nil {
		return value
	}
	return v[key]
}
func merge(a, b object) object {
	v := object{}
	for k, x := range a {
		v[k] = x
	}
	for k, x := range b {
		v[k] = x
	}
	return v
}

var colorPattern = regexp.MustCompile(`^#[a-fA-F0-9]{6}$`)

func color(v any, message string) string {
	s, ok := v.(string)
	if !ok || !colorPattern.MatchString(s) {
		fail(422, message)
	}
	return s
}
func (q *request) owned(kind string, id int64) object {
	query := "SELECT l.* FROM lists l WHERE l.id=? AND l.workspace_id=?"
	if kind == "tasks" {
		query = "SELECT t.* FROM tasks t JOIN lists l ON l.id=t.list_id WHERE t.id=? AND l.workspace_id=?"
	}
	row := q.one(query, id, q.workspace)
	if row == nil {
		fail(404, "Not found.")
	}
	return row
}
func (q *request) snapshot(workspaces []object, workspace object) response {
	var id any
	if workspace != nil {
		id = workspace["id"]
	}
	return response{object{
		"list_shortcuts": q.listShortcuts(),
		"invitations":    q.incomingInvitations(),
		"user":           q.one("SELECT id,name,email,avatar FROM users WHERE id=?", q.user),
		"workspace":      workspace,
		"workspaces":     workspaces,
		"lists":          q.rows("SELECT id,name,description,color,icon,is_favorite,position,favorite_position,view_mode,status_filter,task_sort,sort_descending FROM lists WHERE workspace_id=? ORDER BY position,id", id),
		"tasks":          q.rows("SELECT t.* FROM tasks t JOIN lists l ON l.id=t.list_id WHERE l.workspace_id=? ORDER BY t.position,t.id", id),
	}, 200}
}
func (q *request) dispatch(path string) response {
	method := q.r.Method
	if method == "GET" && path == "health" {
		q.one("SELECT 1")
		return response{object{"status": "ok"}, 200}
	}
	if strings.HasPrefix(path, "auth/") {
		return q.auth(path)
	}
	q.authenticate()
	if path == "android-push" {
		return q.androidPush()
	}
	if path == "notifications" || strings.HasPrefix(path, "notifications/") {
		return q.notifications(path)
	}
	if path == "account" && method == "PATCH" {
		return q.profile()
	}
	if path == "account/password" && method == "POST" {
		return q.changePassword()
	}
	if path == "account/list-shortcuts" {
		switch method {
		case "GET":
			return q.shortcutChoices()
		case "PATCH":
			return q.saveListShortcuts()
		}
	}
	if match := workspaceMembersRoute.FindStringSubmatch(path); match != nil && method == "GET" {
		return q.workspaceMembers(match[1])
	}
	if match := workspaceMemberRoute.FindStringSubmatch(path); match != nil && method == "DELETE" {
		return q.removeWorkspaceMember(match[1], match[2])
	}
	if strings.HasPrefix(path, "workspace-invitations") || workspaceInvitationRoute.MatchString(path) {
		return q.invitations(path)
	}
	workspaces := q.workspaces()
	if path == "workspaces" && method == "GET" {
		return response{workspaces, 200}
	}
	if path == "workspaces" && method == "POST" {
		name := text(q.body, "name", 120, true)
		desc := text(q.body, "description", 2000, false)
		c := color(defaults(q.body, "color", "#9271df"), "Invalid workspace color.")
		return response{q.one("INSERT INTO workspaces(user_id,name,description,color) VALUES(?,?,?,?) RETURNING id,name,description,color,user_id AS owner_id,TRUE AS is_owner,FALSE AS is_shared", q.user, name, desc, c), 201}
	}
	if strings.HasPrefix(path, "workspaces/") && method == "DELETE" {
		id, err := strconv.ParseInt(strings.TrimPrefix(path, "workspaces/"), 10, 64)
		if err != nil || id < 1 {
			fail(404, "Not found.")
		}
		return q.transaction(func() response {
			current := q.lockWorkspace(id)
			if confirmation, ok := q.body["confirmation_name"].(string); !ok || confirmation != current["name"] {
				fail(422, "Type the workspace name exactly to confirm deletion.")
			}
			q.exec("DELETE FROM workspaces WHERE id=?", id)
			remaining := q.workspaces()
			var next object
			for _, candidate := range remaining {
				if next == nil || strconv.FormatInt(number(candidate["id"]), 10) == q.r.URL.Query().Get("workspace_id") {
					next = candidate
				}
			}
			return q.snapshot(remaining, next)
		})
	}
	var workspace object
	if len(workspaces) > 0 {
		workspace = workspaces[0]
	}
	if requested, exists := q.r.URL.Query()["workspace_id"]; exists {
		value := requested[0]
		if !regexp.MustCompile(`^[0-9]+$`).MatchString(value) {
			fail(422, "Invalid workspace.")
		}
		id, err := strconv.ParseInt(value, 10, 64)
		if err != nil {
			fail(422, "Invalid workspace.")
		}
		workspace = nil
		for _, candidate := range workspaces {
			if number(candidate["id"]) == id {
				workspace = candidate
			}
		}
		if workspace == nil {
			fail(404, "Workspace not found.")
		}
	}
	if workspace != nil {
		q.workspace = number(workspace["id"])
	}
	if (path == "workspace" || strings.HasPrefix(path, "workspaces/")) && method == "PATCH" {
		id := q.workspace
		if path != "workspace" {
			parsed, err := strconv.ParseInt(strings.TrimPrefix(path, "workspaces/"), 10, 64)
			if err != nil || parsed < 1 {
				fail(404, "Not found.")
			}
			id = parsed
		}
		return q.transaction(func() response {
			v := merge(q.lockWorkspace(id), q.body)
			return response{q.one("UPDATE workspaces SET name=?,description=?,color=? WHERE id=? RETURNING id,name,description,color,user_id AS owner_id,TRUE AS is_owner, EXISTS (SELECT 1 FROM workspace_invitations i WHERE i.workspace_id=workspaces.id AND i.status='accepted') AS is_shared", text(v, "name", 120, true), text(v, "description", 2000, false), color(v["color"], "Invalid workspace color."), id), 200}
		})
	}
	if path == "workspace" && method == "GET" {
		return q.snapshot(workspaces, workspace)
	}
	if workspace == nil {
		fail(409, "Create a workspace first.")
	}
	if method == "POST" && (path == "lists/reorder" || path == "tasks/reorder") {
		return q.reorder(path)
	}
	return q.crud(path)
}
func remoteIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil {
		return host
	}
	return r.RemoteAddr
}
