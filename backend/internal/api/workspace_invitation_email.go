package api

import (
	"context"
	"errors"
	"fmt"
	"html/template"
	"net/url"
	"os"
	"strings"
)

var workspaceInvitationTemplate = template.Must(template.ParseFS(emailTemplates, "email_layout.html", "workspace_invitation_email.html"))

func sendWorkspaceInvitation(ctx context.Context, recipient, workspace, inviter string) error {
	logo, err := emailLogoURL()
	if err != nil {
		return err
	}
	plain, html, err := workspaceInvitationContent(os.Getenv("ALTITUDE_WEB_URL"), workspace, inviter, logo)
	if err != nil {
		return err
	}
	return sendEmail(ctx, recipient, "Altitude workspace invitation", plain, html)
}

func workspaceInvitationContent(address, workspace, inviter string, logo template.URL) (plain, html string, err error) {
	link, err := url.Parse(address)
	if err != nil || link.Hostname() == "" || link.User != nil || link.Fragment != "" ||
		(link.Scheme != "https" && link.Scheme != "http") {
		return "", "", errors.New("invalid invitation link configuration")
	}
	query := link.Query()
	query.Set("invitations", "1")
	link.RawQuery = query.Encode()
	inviter = strings.Join(strings.Fields(inviter), " ")
	reviewURL := link.String()
	plain = fmt.Sprintf("%s invited you to join %q on Altitude.\r\n\r\nOpen Altitude and sign in with this email address to accept or ignore the invitation.\r\n%s\r\n", inviter, workspace, reviewURL)
	html, err = renderEmail(workspaceInvitationTemplate, struct {
		Title     string
		Logo      template.URL
		Workspace string
		Inviter   string
		ReviewURL string
	}{"You’re invited", logo, workspace, inviter, reviewURL})
	return plain, html, err
}
