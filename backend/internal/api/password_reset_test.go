package api

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestPasswordResetFlow(t *testing.T) {
	store, handler := testAPI(t)
	const email = "reset@example.com"
	access, refresh := register(t, handler, email)
	type delivery struct{ recipient, code string }
	deliveries := make(chan delivery, 2)
	handler = newHandler(store.DB, sendWorkspaceInvitation, func(_ context.Context, recipient, code string) error {
		deliveries <- delivery{recipient, code}
		return nil
	})
	post := func(path string, body object, status int) object {
		t.Helper()
		return expect(t, call(handler, "POST", "auth/password-reset/"+path, "", "", body), status)
	}
	post("request", object{"email": "unknown@example.com"}, 204)
	post("request", object{"email": " Reset@Example.com "}, 204)
	var delivered delivery
	select {
	case delivered = <-deliveries:
	case <-time.After(5 * time.Second):
		t.Fatal("reset email was not captured")
	}
	if delivered.recipient != email || !resetCodePattern.MatchString(delivered.code) {
		t.Fatal("unexpected reset email")
	}
	wrongCode := "000000"
	if delivered.code == wrongCode {
		wrongCode = "000001"
	}
	post("verify", object{"email": email, "code": wrongCode}, 422)
	post("verify", object{"email": "unknown@example.com", "code": delivered.code}, 422)
	verified := post("verify", object{"email": email, "code": delivered.code}, 200)
	post("verify", object{"email": email, "code": delivered.code}, 422)

	const newPassword = "replacement-password-456"
	body := object{"reset_token": strings.Repeat("a", 64), "password": newPassword, "confirm_password": newPassword}
	post("complete", body, 422)
	body["reset_token"] = verified["reset_token"]
	body["confirm_password"] = "mismatch"
	post("complete", body, 422)
	body["confirm_password"] = newPassword
	post("complete", body, 204)
	post("complete", body, 422)
	expect(t, call(handler, "GET", "workspace", access, "", nil), 401)
	expect(t, call(handler, "POST", "auth/refresh", "", refresh, nil), 401)
	expect(t, call(handler, "POST", "auth/login", "", "", object{"email": email, "password": "test-password-123"}), 401)
	expect(t, call(handler, "POST", "auth/login", "", "", object{"email": email, "password": newPassword}), 200)
}

func TestPasswordResetExpiryAndAttemptLimit(t *testing.T) {
	store, handler := testAPI(t)
	const email = "expired@example.com"
	register(t, handler, email)
	now := time.Now()
	_, err := store.DB.Exec(`INSERT INTO password_resets(user_id,code_hash,requested_at,expires_at)
		SELECT id,$1,$2,$3 FROM users WHERE email=$4`, hashPassword("012345"), now.Unix(), now.Add(-time.Second).Unix(), email)
	if err != nil {
		t.Fatal(err)
	}
	verify := func(code string) {
		t.Helper()
		expect(t, call(handler, "POST", "auth/password-reset/verify", "", "", object{"email": email, "code": code}), 422)
	}
	verify("012345")
	if _, err := store.DB.Exec("UPDATE password_resets SET expires_at=$1", now.Add(resetLifetime).Unix()); err != nil {
		t.Fatal(err)
	}
	for range 5 {
		verify("012346")
	}
	verify("012345")
	var attempts int
	if err := store.DB.Get(&attempts, "SELECT attempts FROM password_resets"); err != nil || attempts != 5 {
		t.Fatalf("expected exactly five attempts, got %d (%v)", attempts, err)
	}
}
