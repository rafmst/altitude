package api

import (
	"context"
	"fmt"
	"html/template"
)

var passwordResetTemplate = template.Must(template.ParseFS(emailTemplates, "email_layout.html", "password_reset_email.html"))

func sendPasswordResetEmail(ctx context.Context, recipient, code string) error {
	logo, err := emailLogoURL()
	if err != nil {
		return err
	}
	plain, html, err := passwordResetContent(code, logo)
	if err != nil {
		return err
	}
	return sendEmail(ctx, recipient, "Altitude password reset code", plain, html)
}

func passwordResetContent(code string, logo template.URL) (plain, html string, err error) {
	plain = fmt.Sprintf("Reset your Altitude password\r\n\r\nYour verification code: %s\r\n\r\nEnter this code on the Altitude password reset screen within 10 minutes.\r\n\r\nIf you didn't request a password reset, you can ignore this email.\r\n", code)
	html, err = renderEmail(passwordResetTemplate, struct {
		Title string
		Code  string
		Logo  template.URL
	}{"Reset your password", code, logo})
	return plain, html, err
}
