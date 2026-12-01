package api

import (
	"encoding/base64"
	"image/png"
	"io"
	"mime"
	"mime/multipart"
	"net/mail"
	"strings"
	"testing"
)

func TestPasswordResetEmailAlternatives(t *testing.T) {
	const code = "012345"
	plain, html, err := passwordResetContent(code, "cid:altitude-logo@altitude")
	if err != nil {
		t.Fatal(err)
	}
	raw, err := emailMessage("sender@example.test", "recipient@example.test", "Altitude password reset code", plain, html)
	if err != nil {
		t.Fatal(err)
	}
	message, err := mail.ReadMessage(strings.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	mediaType, params, err := mime.ParseMediaType(message.Header.Get("Content-Type"))
	if err != nil || mediaType != "multipart/alternative" {
		t.Fatalf("unexpected email content type %q: %v", mediaType, err)
	}
	parts := multipart.NewReader(message.Body, params["boundary"])
	assertTextPart := func(parts *multipart.Reader, expected string) string {
		t.Helper()
		part, err := parts.NextPart()
		if err != nil {
			t.Fatal(err)
		}
		data, err := io.ReadAll(part)
		if err != nil {
			t.Fatal(err)
		}
		actual, _, _ := mime.ParseMediaType(part.Header.Get("Content-Type"))
		if actual != expected || !strings.Contains(string(data), code) || !strings.Contains(string(data), "10 minutes") {
			t.Fatalf("expected %s with the six-digit code and expiry", expected)
		}
		return string(data)
	}
	assertTextPart(parts, "text/plain")

	htmlPart, err := parts.NextPart()
	if err != nil {
		t.Fatal(err)
	}
	mediaType, params, err = mime.ParseMediaType(htmlPart.Header.Get("Content-Type"))
	if err != nil || mediaType != "multipart/related" {
		t.Fatalf("expected HTML with an inline image, got %q (%v)", mediaType, err)
	}
	related := multipart.NewReader(htmlPart, params["boundary"])
	html = assertTextPart(related, "text/html")
	logo, err := related.NextPart()
	if err != nil {
		t.Fatal(err)
	}
	id := strings.Trim(logo.Header.Get("Content-ID"), "<>")
	if id == "" || !strings.Contains(html, `src="cid:`+id+`"`) ||
		logo.Header.Get("Content-Type") != "image/png" || logo.Header.Get("Content-Disposition") != "inline" {
		t.Fatalf("HTML does not reference the inline logo: %v", logo.Header)
	}
	if _, err := png.Decode(base64.NewDecoder(base64.StdEncoding, logo)); err != nil {
		t.Fatalf("invalid embedded PNG: %v", err)
	}
	if _, err := related.NextPart(); err != io.EOF {
		t.Fatalf("expected a closed related MIME boundary, got %v", err)
	}
	if _, err := parts.NextPart(); err != io.EOF {
		t.Fatalf("expected a closed alternative MIME boundary, got %v", err)
	}
}
