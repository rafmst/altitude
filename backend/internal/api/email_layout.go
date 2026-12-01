package api

import (
	"embed"
	"errors"
	"html/template"
	"net/url"
	"os"
	"strings"
)

//go:embed email_layout.html password_reset_email.html workspace_invitation_email.html
var emailTemplates embed.FS

func emailLogoURL() (template.URL, error) {
	if os.Getenv("BREVO_API_KEY") == "" {
		return "cid:altitude-logo@altitude", nil
	}
	raw := os.Getenv("BREVO_LOGO_URL")
	if raw == "" {
		return "", nil
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" || parsed.User != nil {
		return "", errors.New("invalid Brevo logo URL")
	}
	return template.URL(parsed.String()), nil
}

func renderEmail(layout *template.Template, data any) (string, error) {
	var content strings.Builder
	err := layout.ExecuteTemplate(&content, "email_layout.html", data)
	return content.String(), err
}
