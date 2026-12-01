package api

import (
	"context"
	_ "embed"
	"fmt"
	"html/template"
	"net/url"
	"os"
	"strings"
)

//go:embed password_reset_email.html
var passwordResetHTML string

var passwordResetTemplate = template.Must(template.New("password reset email").Parse(passwordResetHTML))

func sendPasswordResetEmail(ctx context.Context, recipient, code string) error {
	logo := template.URL("cid:altitude-logo@altitude")
	if os.Getenv("BREVO_API_KEY") != "" {
		logo = ""
		if raw := os.Getenv("BREVO_LOGO_URL"); raw != "" {
			parsed, err := url.Parse(raw)
			if err != nil || parsed.Scheme != "https" || parsed.Hostname() == "" || parsed.User != nil {
				return fmt.Errorf("invalid Brevo logo URL")
			}
			logo = template.URL(parsed.String())
		}
	}
	plain, html, err := passwordResetContent(code, logo)
	if err != nil {
		return err
	}
	return sendEmail(ctx, recipient, "Altitude password reset code", plain, html)
}

func passwordResetContent(code string, logo template.URL) (plain, html string, err error) {
	plain = fmt.Sprintf("Reset your Altitude password\r\n\r\nYour verification code: %s\r\n\r\nEnter this code on the Altitude password reset screen within 10 minutes.\r\n\r\nIf you didn't request a password reset, you can ignore this email.\r\n", code)
	var content strings.Builder
	if err := passwordResetTemplate.Execute(&content, struct {
		Code string
		Logo template.URL
	}{code, logo}); err != nil {
		return "", "", err
	}
	return plain, content.String(), nil
}
