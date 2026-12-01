package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestBrevoEmail(t *testing.T) {
	const key = "test-key"
	const sender = "sender@example.test"
	const recipient = "recipient@example.test"
	const logo = "https://example.test/altitude.png"
	plain, html, err := passwordResetContent("012345", logo)
	if err != nil {
		t.Fatal(err)
	}
	requests := make(chan object, 2)
	first := true
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/v3/smtp/email" ||
			r.Header.Get("api-key") != key || r.Header.Get("Content-Type") != "application/json" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		var body object
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		requests <- body
		if first {
			first = false
			w.WriteHeader(http.StatusCreated)
		} else {
			http.Error(w, "unexpected provider diagnostics", http.StatusUnauthorized)
		}
	}))
	defer server.Close()
	endpoint := server.URL + "/v3/smtp/email"
	if err := sendBrevoEmail(context.Background(), endpoint, key, sender, recipient, "Altitude password reset code", plain, html); err != nil {
		t.Fatal(err)
	}
	body := <-requests
	if body["sender"].(map[string]any)["email"] != sender ||
		body["to"].([]any)[0].(map[string]any)["email"] != recipient {
		t.Fatalf("unexpected routing fields: %v", body)
	}
	content, _ := body["htmlContent"].(string)
	if !strings.Contains(content, logo) || !strings.Contains(content, "012345") || body["textContent"] != plain {
		t.Fatal("expected the reset code and HTTPS logo in HTML with a plain-text fallback")
	}
	err = sendBrevoEmail(context.Background(), endpoint, key, sender, recipient, "Altitude workspace invitation", "Invitation text", "")
	if err == nil || err.Error() != "Brevo returned HTTP 401" {
		t.Fatalf("expected a sanitized provider status, got %v", err)
	}
	body = <-requests
	if body["textContent"] != "Invitation text" || body["htmlContent"] != nil {
		t.Fatal("expected the plain-text workspace invitation")
	}
}
