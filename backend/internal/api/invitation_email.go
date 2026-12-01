package api

import (
	"context"
	"crypto/tls"
	_ "embed"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"net/url"
	"os"
	"strings"
)

func sendWorkspaceInvitation(ctx context.Context, recipient, workspace, inviter string) error {
	link, err := url.Parse(os.Getenv("ALTITUDE_WEB_URL"))
	if err != nil || link.Hostname() == "" || link.User != nil || link.Fragment != "" ||
		(link.Scheme != "https" && link.Scheme != "http") {
		return errors.New("invalid invitation link configuration")
	}
	query := link.Query()
	query.Set("invitations", "1")
	link.RawQuery = query.Encode()
	message := fmt.Sprintf("%s invited you to join %q on Altitude.\r\n\r\nOpen Altitude and sign in with this email address to accept or ignore the invitation.\r\n%s\r\n", strings.Join(strings.Fields(inviter), " "), workspace, link)
	return sendEmail(ctx, recipient, "Altitude workspace invitation", message, "")
}

func sendEmail(ctx context.Context, recipient, subject, plain, html string) error {
	if key := os.Getenv("BREVO_API_KEY"); key != "" {
		return sendBrevoEmail(ctx, "https://api.brevo.com/v3/smtp/email", key, os.Getenv("BREVO_FROM"), recipient, subject, plain, html)
	}
	return sendSMTPEmail(ctx, recipient, subject, plain, html)
}

func sendSMTPEmail(ctx context.Context, recipient, subject, plain, html string) error {
	address := os.Getenv("SMTP_ADDRESS")
	host, _, err := net.SplitHostPort(address)
	from := os.Getenv("SMTP_FROM")
	sender, senderErr := mail.ParseAddress(from)
	recipientAddress, recipientErr := mail.ParseAddress(recipient)
	if err != nil || host == "" || senderErr != nil || sender.Address != from ||
		recipientErr != nil || recipientAddress.Address != recipient {
		return errors.New("invalid email configuration or address")
	}

	message, err := emailMessage(from, recipient, subject, plain, html)
	if err != nil {
		return err
	}
	conn, err := (&net.Dialer{}).DialContext(ctx, "tcp", address)
	if err != nil {
		return err
	}
	defer conn.Close()
	if deadline, ok := ctx.Deadline(); ok {
		if err := conn.SetDeadline(deadline); err != nil {
			return err
		}
	}
	stop := context.AfterFunc(ctx, func() { _ = conn.Close() })
	defer stop()

	client, err := smtp.NewClient(conn, host)
	if err != nil {
		return err
	}
	if err := client.StartTLS(&tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}); err != nil {
		return err
	}
	if username := os.Getenv("SMTP_USERNAME"); username != "" {
		if err := client.Auth(smtp.PlainAuth("", username, os.Getenv("SMTP_PASSWORD"), host)); err != nil {
			return err
		}
	}
	if err := client.Mail(from); err != nil {
		return err
	}
	if err := client.Rcpt(recipient); err != nil {
		return err
	}
	data, err := client.Data()
	if err != nil {
		return err
	}
	if _, err := data.Write([]byte(message)); err != nil {
		return err
	}
	return data.Close()
}

func emailMessage(from, recipient, subject, plain, html string) (string, error) {
	var message strings.Builder
	fmt.Fprintf(&message, "From: %s\r\nTo: %s\r\nSubject: %s\r\nMIME-Version: 1.0\r\n", from, recipient, subject)
	if html == "" {
		message.WriteString("Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n")
		err := writeQuotedPrintable(&message, plain)
		return message.String(), err
	}
	parts := multipart.NewWriter(&message)
	fmt.Fprintf(&message, "Content-Type: multipart/alternative; boundary=%q\r\n\r\n", parts.Boundary())
	if err := writeTextPart(parts, "text/plain", plain); err != nil {
		return "", err
	}
	if err := writeHTMLWithLogo(parts, html); err != nil {
		return "", err
	}
	if err := parts.Close(); err != nil {
		return "", err
	}
	return message.String(), nil
}

//go:embed altitude_email_logo.png
var emailLogo []byte

func writeHTMLWithLogo(parent *multipart.Writer, html string) error {
	var body strings.Builder
	related := multipart.NewWriter(&body)
	if err := writeTextPart(related, "text/html", html); err != nil {
		return err
	}

	imageHeaders := textproto.MIMEHeader{}
	imageHeaders.Set("Content-Type", "image/png")
	imageHeaders.Set("Content-ID", "<altitude-logo@altitude>")
	imageHeaders.Set("Content-Disposition", "inline")
	imageHeaders.Set("Content-Transfer-Encoding", "base64")
	image, err := related.CreatePart(imageHeaders)
	if err != nil {
		return err
	}
	encoded := base64.StdEncoding.EncodeToString(emailLogo)
	// MIME base64 lines may have at most 76 characters.
	for len(encoded) > 76 {
		if _, err := io.WriteString(image, encoded[:76]+"\r\n"); err != nil {
			return err
		}
		encoded = encoded[76:]
	}
	if _, err := io.WriteString(image, encoded); err != nil {
		return err
	}
	if err := related.Close(); err != nil {
		return err
	}

	headers := textproto.MIMEHeader{}
	headers.Set("Content-Type", fmt.Sprintf("multipart/related; type=%q; boundary=%q", "text/html", related.Boundary()))
	destination, err := parent.CreatePart(headers)
	if err != nil {
		return err
	}
	_, err = io.WriteString(destination, body.String())
	return err
}

func writeTextPart(parts *multipart.Writer, contentType, body string) error {
	headers := textproto.MIMEHeader{}
	headers.Set("Content-Type", contentType+"; charset=UTF-8")
	headers.Set("Content-Transfer-Encoding", "quoted-printable")
	destination, err := parts.CreatePart(headers)
	if err != nil {
		return err
	}
	return writeQuotedPrintable(destination, body)
}

func writeQuotedPrintable(destination io.Writer, content string) error {
	body := quotedprintable.NewWriter(destination)
	if _, err := body.Write([]byte(content)); err != nil {
		return err
	}
	return body.Close()
}
