package api

import (
	"context"
	"log/slog"
	"net/mail"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const workspaceAccess = `(w.user_id=? OR EXISTS (
	SELECT 1 FROM workspace_invitations i
	WHERE i.workspace_id=w.id AND i.invitee_id=? AND i.status='accepted'
))`

var workspaceInvitationRoute = regexp.MustCompile(`^workspaces/([1-9][0-9]*)/invitations$`)
var invitationDecisionRoute = regexp.MustCompile(`^workspace-invitations/([1-9][0-9]*)$`)

type invitationSender func(ctx context.Context, recipient, workspace, inviter string) error

func (q *request) workspaces() []object {
	return q.rows(`SELECT w.id,w.name,w.description,w.color,w.user_id AS owner_id,w.user_id=? AS is_owner,
		EXISTS (SELECT 1 FROM workspace_invitations i WHERE i.workspace_id=w.id AND i.status='accepted') AS is_shared
		FROM workspaces w WHERE `+workspaceAccess+` ORDER BY w.id`, q.user, q.user, q.user)
}

func (q *request) incomingInvitations() []object {
	return q.rows(`SELECT i.id,w.id AS workspace_id,w.name AS workspace_name,w.color AS workspace_color,
		u.name AS inviter_name,u.avatar AS inviter_avatar
		FROM workspace_invitations i JOIN workspaces w ON w.id=i.workspace_id
		JOIN users u ON u.id=w.user_id
		WHERE i.invitee_id=? AND i.status='pending' ORDER BY i.id`, q.user)
}

func (q *request) invitations(path string) response {
	method := q.r.Method
	if match := workspaceInvitationRoute.FindStringSubmatch(path); match != nil {
		id, err := strconv.ParseInt(match[1], 10, 64)
		if err != nil {
			fail(404, "Workspace not found.")
		}
		switch method {
		case "GET":
			q.invitationWorkspace(id)
			return response{q.rows(`SELECT i.id,u.email,i.status FROM workspace_invitations i
				JOIN users u ON u.id=i.invitee_id
				WHERE i.workspace_id=? AND i.status IN ('pending','accepted') ORDER BY i.id`, id), 200}
		case "POST":
			return q.invite(id)
		}
	}
	if path == "workspace-invitations" && method == "GET" {
		return response{q.incomingInvitations(), 200}
	}
	if match := invitationDecisionRoute.FindStringSubmatch(path); match != nil && method == "PATCH" {
		id, err := strconv.ParseInt(match[1], 10, 64)
		if err != nil {
			fail(404, "Invitation not found.")
		}
		status := text(q.body, "status", 8, true)
		if status != "accepted" && status != "ignored" {
			fail(422, "Choose whether to accept or ignore the invitation.")
		}
		row := q.one(`UPDATE workspace_invitations SET status=?
			WHERE id=? AND invitee_id=? AND status IN ('pending',?) RETURNING workspace_id`, status, id, q.user, status)
		if row == nil {
			fail(404, "Invitation is no longer available.")
		}
		return response{row, 200}
	}
	fail(404, "Not found.")
	return response{}
}

func (q *request) invitationWorkspace(id int64) object {
	workspace := q.one(`SELECT w.name,u.name AS inviter FROM workspaces w
		JOIN users u ON u.id=w.user_id WHERE w.id=? AND w.user_id=?`, id, q.user)
	if workspace == nil {
		fail(404, "Workspace not found.")
	}
	return workspace
}

func (q *request) invite(id int64) response {
	workspace := q.invitationWorkspace(id)
	email := strings.ToLower(text(q.body, "email", 254, true))
	address, err := mail.ParseAddress(email)
	if err != nil || address.Address != email {
		fail(422, "Enter the email address of an Altitude account.")
	}
	q.throttleBucket(digest("workspace-invite:" + strconv.FormatInt(q.user, 10)))
	invitee := q.one("SELECT id,email FROM users WHERE lower(email)=? AND id<>?", email, q.user)
	if invitee == nil {
		fail(422, "Enter the email address of another Altitude account.")
	}
	return q.transaction(func() response {
		row := q.one(`INSERT INTO workspace_invitations(workspace_id,invitee_id) VALUES(?,?)
			ON CONFLICT DO NOTHING RETURNING id,status`, id, invitee["id"])
		if row == nil {
			fail(409, "This account has already been invited.")
		}
		ctx, cancel := context.WithTimeout(q.ctx, 10*time.Second)
		defer cancel()
		if err := q.sendInvitation(ctx, invitee["email"].(string), workspace["name"].(string), workspace["inviter"].(string)); err != nil {
			slog.Warn("workspace invitation email delivery failed")
			fail(503, "Could not send the invitation email. Try again later.")
		}
		row["email"] = invitee["email"]
		return response{row, 201}
	})
}
