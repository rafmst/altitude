package api

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"regexp"
	"time"

	"github.com/jmoiron/sqlx"
	"golang.org/x/oauth2"
	"golang.org/x/oauth2/jwt"
)

var pushRegistration = regexp.MustCompile(`^[a-f0-9-]{36}$`)
var pushToken = regexp.MustCompile(`^[A-Za-z0-9:_-]+$`)
var fcmProject = regexp.MustCompile(`^[a-z0-9-]+$`)

func (q *request) androidPush() response {
	registration, _ := q.body["registration_id"].(string)
	if !pushRegistration.MatchString(registration) {
		fail(400, "Invalid Android push registration.")
	}
	switch q.r.Method {
	case http.MethodPost:
		if !q.androidPushEnabled {
			fail(503, "Android push notifications are unavailable on this server.")
		}
		token, _ := q.body["token"].(string)
		if len(token) > 4096 || !pushToken.MatchString(token) {
			fail(400, "Invalid Android push token.")
		}
		return q.transaction(func() response {
			// Token refresh, sign-in, and periodic renewal can race on the same installation.
			q.exec("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", token)
			q.exec("DELETE FROM android_push_devices WHERE token=? AND registration_id<>?", token, registration)
			if q.exec(`INSERT INTO android_push_devices(registration_id,token,user_id)
				VALUES(?,?,?) ON CONFLICT(registration_id) DO UPDATE
				SET token=EXCLUDED.token,expires_at=now()+interval '30 days'
				WHERE android_push_devices.user_id=EXCLUDED.user_id`, registration, token, q.user) == 0 {
				fail(409, "Android push registration belongs to another account.")
			}
			return response{nil, 204}
		})
	case http.MethodDelete:
		q.exec("DELETE FROM android_push_devices WHERE registration_id=? AND user_id=?", registration, q.user)
		return response{nil, 204}
	default:
		fail(405, "Method not allowed.")
		return response{}
	}
}

type androidPushSender struct {
	client   *http.Client
	endpoint string
}

// StartAndroidPush starts the optional FCM delivery worker.
func StartAndroidPush(ctx context.Context, db *sqlx.DB, credentials string) error {
	if credentials == "" {
		return nil
	}
	raw, err := os.ReadFile(credentials)
	if err != nil {
		return fmt.Errorf("read FCM credentials: %w", err)
	}
	var config struct {
		Project string `json:"project_id"`
		Email   string `json:"client_email"`
		Key     string `json:"private_key"`
	}
	if err := json.Unmarshal(raw, &config); err != nil {
		return fmt.Errorf("parse FCM credentials: %w", err)
	}
	if !fcmProject.MatchString(config.Project) || config.Email == "" || config.Key == "" {
		return errors.New("FCM credentials must contain a service account and project")
	}
	auth := jwt.Config{
		Email: config.Email, PrivateKey: []byte(config.Key),
		Scopes:   []string{"https://www.googleapis.com/auth/firebase.messaging"},
		TokenURL: "https://oauth2.googleapis.com/token",
	}
	client := auth.Client(context.WithValue(ctx, oauth2.HTTPClient, &http.Client{Timeout: 10 * time.Second}))
	client.Timeout = 10 * time.Second
	sender := androidPushSender{client, "https://fcm.googleapis.com/v1/projects/" + config.Project + "/messages:send"}
	go sender.run(ctx, db)
	return nil
}

func (s androidPushSender) run(ctx context.Context, db *sqlx.DB) {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	for {
		for range 20 {
			worked, err := s.deliverNext(ctx, db)
			if err != nil && ctx.Err() == nil {
				slog.Warn("Android push delivery queue unavailable", "error", err)
			}
			if err != nil || !worked {
				break
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s androidPushSender) deliverNext(ctx context.Context, db *sqlx.DB) (bool, error) {
	tx, err := db.BeginTxx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	var job struct {
		ID           int64  `db:"id"`
		Attempts     int    `db:"attempts"`
		Notification int64  `db:"notification_id"`
		Registration string `db:"registration_id"`
		Token        string `db:"token"`
		Kind         string `db:"kind"`
		Eligible     bool   `db:"eligible"`
	}
	err = tx.GetContext(ctx, &job, `SELECT p.id,p.attempts,p.notification_id,p.registration_id,d.token,n.kind,
		(d.expires_at>now() AND n.read_at IS NULL AND
		n.created_at>=EXTRACT(EPOCH FROM now()-interval '1 hour')::BIGINT AND
		(n.kind='workspace_invited' OR w.user_id=d.user_id OR EXISTS (
			SELECT 1 FROM workspace_invitations i
			WHERE i.workspace_id=w.id AND i.invitee_id=d.user_id AND i.status='accepted'
		))) AS eligible
		FROM android_push_queue p JOIN android_push_devices d USING (registration_id)
		JOIN notifications n ON n.id=p.notification_id JOIN workspaces w ON w.id=n.workspace_id
		WHERE p.next_attempt<=now()
		ORDER BY p.next_attempt,p.id LIMIT 1 FOR UPDATE OF p SKIP LOCKED`)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	delivered, unregistered := true, false
	if job.Eligible {
		delivered, unregistered = s.send(ctx, job.Token, job.Registration, job.Notification, job.Kind)
	}
	switch {
	case delivered || unregistered || job.Attempts >= 7:
		_, err = tx.ExecContext(ctx, "DELETE FROM android_push_queue WHERE id=$1", job.ID)
	default:
		_, err = tx.ExecContext(ctx, `UPDATE android_push_queue SET attempts=attempts+1,
			next_attempt=now()+interval '10 seconds' * power(2, attempts)
			WHERE id=$1`, job.ID)
	}
	if err != nil {
		return false, err
	}
	if err = tx.Commit(); err != nil {
		return false, err
	}
	if unregistered {
		_, err = db.ExecContext(ctx, "DELETE FROM android_push_devices WHERE registration_id=$1 AND token=$2", job.Registration, job.Token)
	}
	return true, err
}

func (s androidPushSender) send(ctx context.Context, token, registration string, id int64, kind string) (bool, bool) {
	payload, _ := json.Marshal(object{"message": object{
		"token":   token,
		"android": object{"priority": "HIGH", "ttl": "3600s"},
		"data": map[string]string{
			"registration_id": registration,
			"notification_id": fmt.Sprint(id),
			"kind":            kind,
		},
	}})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.endpoint, bytes.NewReader(payload))
	if err != nil {
		return false, false
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := s.client.Do(req)
	if err != nil {
		return false, false
	}
	defer res.Body.Close()
	if res.StatusCode >= 200 && res.StatusCode < 300 {
		return true, false
	}
	var body struct {
		Error struct {
			Details []struct {
				Code string `json:"errorCode"`
			} `json:"details"`
		} `json:"error"`
	}
	if json.NewDecoder(res.Body).Decode(&body) == nil {
		for _, detail := range body.Error.Details {
			if detail.Code == "UNREGISTERED" {
				return false, true
			}
		}
	}
	slog.Warn("FCM rejected Android push", "status", res.StatusCode)
	return false, false
}
