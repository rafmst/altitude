package api

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/mail"
	"os"
	"regexp"
	"strings"
	"time"
)

func digest(s string) string { hash := sha256.Sum256([]byte(s)); return hex.EncodeToString(hash[:]) }
func random(n int) string {
	b := make([]byte, n)
	_, err := rand.Read(b)
	must(err)
	return hex.EncodeToString(b)
}

var bearer = regexp.MustCompile(`^Bearer ([a-f0-9]{64})$`)

func (q *request) authenticate() {
	match := bearer.FindStringSubmatch(q.r.Header.Get("Authorization"))
	if match == nil {
		fail(401, "Please sign in.")
	}
	row := q.one("SELECT user_id FROM tokens WHERE token_hash=? AND kind='access' AND expires_at>?", digest(match[1]), time.Now().Unix())
	if row == nil {
		fail(401, "Session expired.")
	}
	q.user = number(row["user_id"])
}
func (q *request) throttle() {
	q.throttleBucket(digest(remoteIP(q.r)))
}
func (q *request) throttleBucket(bucket string) {
	now := time.Now().Unix()
	q.exec("DELETE FROM auth_attempts WHERE resets_at<?", now)
	row := q.one(`INSERT INTO auth_attempts(bucket,attempts,resets_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=auth_attempts.attempts+1 WHERE auth_attempts.attempts<20 RETURNING attempts`, bucket, now+900)
	if row == nil {
		fail(429, "Too many attempts. Try again in 15 minutes.")
	}
}
func (q *request) cookie(value string, expires time.Time) {
	http.SetCookie(q.w, &http.Cookie{Name: "height_refresh", Value: value, Path: "/api/auth", Expires: expires, Secure: os.Getenv("COOKIE_SECURE") != "0", HttpOnly: true, SameSite: http.SameSiteStrictMode})
}
func (q *request) issue(user int64, family string) response {
	access, refresh := random(32), random(48)
	now := time.Now()
	q.exec("INSERT INTO tokens(token_hash,user_id,kind,family,expires_at) VALUES(?,?,'access',?,?),(?,?,'refresh',?,?)", digest(access), user, family, now.Unix()+900, digest(refresh), user, family, now.Unix()+2592000)
	q.cookie(refresh, now.Add(30*24*time.Hour))
	return response{object{"access_token": access, "expires_in": 900}, 200}
}
func (q *request) auth(path string) response {
	if q.r.Method != "POST" {
		fail(405, "Method not allowed.")
	}
	switch path {
	case "auth/password-reset/request":
		return q.requestPasswordReset()
	case "auth/password-reset/verify":
		return q.verifyPasswordReset()
	case "auth/password-reset/complete":
		return q.completePasswordReset()
	}
	if path == "auth/register" || path == "auth/login" {
		q.throttle()
		email := strings.ToLower(text(q.body, "email", 254, true))
		password, ok := q.body["password"].(string)
		address, err := mail.ParseAddress(email)
		if err != nil || address.Address != email || !ok || len(password) < 12 || len(password) > 128 {
			fail(422, "Enter a valid email and a password of 12–128 characters.")
		}
		if path == "auth/register" {
			name := text(q.body, "name", 120, true)
			confirmation, ok := q.body["confirm_password"].(string)
			if !ok || confirmation != password {
				fail(422, "Passwords do not match.")
			}
			hash := hashPassword(password)
			return q.transaction(func() response {
				row := q.one("INSERT INTO users(name,email,password_hash) VALUES(?,?,?) ON CONFLICT DO NOTHING RETURNING id", name, email, hash)
				if row == nil {
					fail(409, "Unable to create account with this email.")
				}
				return q.issue(number(row["id"]), random(24))
			})
		}
		return q.transaction(func() response {
			row := q.one("SELECT id,password_hash FROM users WHERE lower(email)=? FOR UPDATE", email)
			hash := "$2y$12$jMvl.c6xt8IaFICxA7sZ9udmUemQETgJ3kSGwl0NVTw1ESGa6T9.C"
			if row != nil {
				hash = row["password_hash"].(string)
			}
			valid := verifyPassword(password, hash)
			if !valid || row == nil {
				fail(401, "Invalid email or password.")
			}
			return q.issue(number(row["id"]), random(24))
		})
	}
	raw := ""
	if cookie, err := q.r.Cookie("height_refresh"); err == nil {
		raw = cookie.Value
	}
	hash := digest(raw)
	if path == "auth/logout" {
		return q.transaction(func() response {
			row := q.one("SELECT user_id,family FROM tokens WHERE token_hash=? AND kind='refresh'", hash)
			if row != nil {
				q.one("SELECT id FROM users WHERE id=? FOR UPDATE", row["user_id"])
				q.exec("DELETE FROM tokens WHERE family=?", row["family"])
			}
			q.cookie("", time.Unix(1, 0))
			return response{nil, 204}
		})
	}
	if path != "auth/refresh" {
		fail(404, "Not found.")
	}
	// Serialize a family's refreshes, including replay revocation. Return errors after commit.
	return q.transaction(func() response {
		row := q.one("SELECT user_id,family FROM tokens WHERE token_hash=? AND kind='refresh'", hash)
		if row == nil {
			return response{object{"error": "Session expired. Please sign in."}, 401}
		}
		q.one("SELECT id FROM users WHERE id=? FOR UPDATE", row["user_id"])
		row = q.one("SELECT * FROM tokens WHERE token_hash=? AND kind='refresh' FOR UPDATE", hash)
		if row == nil || number(row["expires_at"]) < time.Now().Unix() {
			return response{object{"error": "Session expired. Please sign in."}, 401}
		}
		if row["used_at"] != nil {
			q.exec("DELETE FROM tokens WHERE family=?", row["family"])
			return response{object{"error": "Session revoked. Please sign in."}, 401}
		}
		q.exec("UPDATE tokens SET used_at=? WHERE token_hash=?", time.Now().Unix(), hash)
		return q.issue(number(row["user_id"]), row["family"].(string))
	})
}
func (q *request) changePassword() response {
	q.throttle()
	current, ok := q.body["current_password"].(string)
	password, valid := q.body["password"].(string)
	if !ok || len(current) > 128 || !valid || len(password) < 12 || len(password) > 128 {
		fail(422, "Use a password of 12–128 characters.")
	}
	if confirmation, ok := q.body["confirm_password"].(string); !ok || confirmation != password {
		fail(422, "Passwords do not match.")
	}
	return q.transaction(func() response {
		row := q.one("SELECT password_hash FROM users WHERE id=? FOR UPDATE", q.user)
		if !verifyPassword(current, row["password_hash"].(string)) {
			fail(422, "Current password is incorrect.")
		}
		if current == password {
			fail(422, "Choose a different new password.")
		}
		family := q.one("SELECT family FROM tokens WHERE token_hash=? AND user_id=? AND expires_at>?", digest(strings.TrimPrefix(q.r.Header.Get("Authorization"), "Bearer ")), q.user, time.Now().Unix())
		if family == nil {
			fail(401, "Session expired.")
		}
		q.exec("UPDATE users SET password_hash=? WHERE id=?", hashPassword(password), q.user)
		q.exec("DELETE FROM tokens WHERE user_id=? AND family<>?", q.user, family["family"])
		q.exec("DELETE FROM password_resets WHERE user_id=?", q.user)
		return response{nil, 204}
	})
}
