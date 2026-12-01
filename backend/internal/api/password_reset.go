package api

import (
	"context"
	"crypto/rand"
	"fmt"
	"log/slog"
	"math/big"
	"net/mail"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/jmoiron/sqlx"
)

const resetLifetime = 10 * time.Minute

type resetSender func(ctx context.Context, recipient, code string) error

var (
	resetCodePattern  = regexp.MustCompile(`^[0-9]{6}$`)
	resetGrantPattern = regexp.MustCompile(`^[a-f0-9]{64}$`)
	dummyResetHash    = sync.OnceValue(func() string { return hashPassword("000000") })
)

func resetEmail(body object) string {
	email := strings.ToLower(text(body, "email", 254, true))
	address, err := mail.ParseAddress(email)
	if err != nil || address.Address != email {
		fail(422, "Enter a valid email address.")
	}
	return email
}

// Run identical request handling for known and unknown emails. SMTP latency and
// delivery errors stay out of the public response, and concurrency is bounded.
func passwordResetQueue(db *sqlx.DB, send resetSender) func(string) bool {
	slots := make(chan struct{}, 8)
	return func(email string) bool {
		select {
		case slots <- struct{}{}:
		default:
			return false
		}
		go func() {
			defer func() {
				<-slots
				if recover() != nil {
					slog.Error("password reset request could not be processed")
				}
			}()
			ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
			defer cancel()
			q := &request{db: db, ctx: ctx}
			q.deliverPasswordReset(email, send)
		}()
		return true
	}
}

func (q *request) deliverPasswordReset(email string, send resetSender) {
	user := q.one("SELECT id,email FROM users WHERE lower(email)=?", email)
	if user == nil {
		return
	}
	value, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	must(err)
	code := fmt.Sprintf("%06d", value.Int64())
	hash := hashPassword(code)
	now := time.Now()
	result := q.transaction(func() response {
		id := user["id"]
		if q.one("SELECT id FROM users WHERE id=? FOR UPDATE", id) == nil {
			return response{}
		}
		row := q.one(`INSERT INTO password_resets(user_id,code_hash,requested_at,expires_at) VALUES(?,?,?,?)
			ON CONFLICT (user_id) DO UPDATE SET code_hash=EXCLUDED.code_hash,requested_at=EXCLUDED.requested_at,
			expires_at=EXCLUDED.expires_at,attempts=0,grant_hash=NULL
			WHERE password_resets.expires_at<=? OR
				(password_resets.grant_hash IS NULL AND password_resets.requested_at<=?)
			RETURNING user_id`, id, hash, now.Unix(), now.Add(resetLifetime).Unix(), now.Unix(), now.Add(-time.Minute).Unix())
		return response{value: row != nil}
	})
	if result.value != true {
		return
	}
	ctx, cancel := context.WithTimeout(q.ctx, 10*time.Second)
	defer cancel()
	if err := send(ctx, user["email"].(string), code); err != nil {
		slog.Warn("password reset email delivery failed")
		q.exec("DELETE FROM password_resets WHERE user_id=? AND code_hash=? AND grant_hash IS NULL", user["id"], hash)
	}
}

func (q *request) requestPasswordReset() response {
	email := resetEmail(q.body)
	q.throttleBucket(digest("password-reset-request:" + remoteIP(q.r)))
	if !q.queuePasswordReset(email) {
		fail(503, "Password reset is busy. Try again shortly.")
	}
	return response{nil, 204}
}

func (q *request) verifyPasswordReset() response {
	email := resetEmail(q.body)
	code := text(q.body, "code", 6, true)
	if !resetCodePattern.MatchString(code) {
		fail(422, "Enter the six-digit code.")
	}
	q.throttleBucket(digest("password-reset-verify:" + remoteIP(q.r)))
	row := q.one(`UPDATE password_resets r SET attempts=r.attempts+1 FROM users u
		WHERE u.id=r.user_id AND lower(u.email)=? AND r.grant_hash IS NULL AND r.expires_at>? AND r.attempts<5
		RETURNING r.user_id,r.code_hash`, email, time.Now().Unix())
	hash := dummyResetHash()
	if row != nil {
		hash = row["code_hash"].(string)
	}
	if !verifyPassword(code, hash) || row == nil {
		fail(422, "The code is invalid or expired.")
	}
	grant := random(32)
	now := time.Now()
	if q.exec(`UPDATE password_resets SET grant_hash=?,expires_at=?
		WHERE user_id=? AND code_hash=? AND grant_hash IS NULL AND expires_at>?`,
		digest(grant), now.Add(resetLifetime).Unix(), row["user_id"], hash, now.Unix()) == 0 {
		fail(422, "The code is invalid or expired.")
	}
	return response{object{"reset_token": grant}, 200}
}

func (q *request) completePasswordReset() response {
	grant := text(q.body, "reset_token", 64, true)
	if !resetGrantPattern.MatchString(grant) {
		fail(422, "The reset session is invalid or expired.")
	}
	password, ok := q.body["password"].(string)
	if !ok || len(password) < 12 || len(password) > 128 {
		fail(422, "Use a password of 12–128 characters.")
	}
	if confirmation, ok := q.body["confirm_password"].(string); !ok || confirmation != password {
		fail(422, "Passwords do not match.")
	}
	grantHash := digest(grant)
	return q.transaction(func() response {
		reset := q.one("SELECT user_id FROM password_resets WHERE grant_hash=? AND expires_at>?", grantHash, time.Now().Unix())
		if reset == nil {
			fail(422, "The reset session is invalid or expired.")
		}
		user := reset["user_id"]
		q.one("SELECT id FROM users WHERE id=? FOR UPDATE", user)
		if q.exec("DELETE FROM password_resets WHERE user_id=? AND grant_hash=? AND expires_at>?", user, grantHash, time.Now().Unix()) == 0 {
			fail(422, "The reset session is invalid or expired.")
		}
		q.exec("UPDATE users SET password_hash=? WHERE id=?", hashPassword(password), user)
		q.exec("DELETE FROM tokens WHERE user_id=?", user)
		return response{nil, 204}
	})
}
