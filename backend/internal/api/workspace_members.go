package api

import (
	"regexp"
	"strconv"
)

var workspaceMembersRoute = regexp.MustCompile(`^workspaces/([1-9][0-9]*)/members$`)
var workspaceMemberRoute = regexp.MustCompile(`^workspaces/([1-9][0-9]*)/members/([1-9][0-9]*)$`)

func (q *request) workspaceMembers(rawID string) response {
	id, err := strconv.ParseInt(rawID, 10, 64)
	if err != nil {
		fail(404, "Workspace not found.")
	}
	members := q.rows(`SELECT u.id,u.name,u.avatar,TRUE AS is_owner
		FROM workspaces w
		CROSS JOIN LATERAL (
			SELECT w.user_id AS user_id
			UNION ALL
			SELECT i.invitee_id FROM workspace_invitations i
			WHERE i.workspace_id=w.id AND i.status='accepted'
		) member
		JOIN users u ON u.id=member.user_id
		WHERE w.id=? AND `+workspaceAccess+`
		ORDER BY lower(u.name),u.id`, id, q.user, q.user)
	if len(members) == 0 {
		fail(404, "Workspace not found.")
	}
	return response{members, 200}
}

func (q *request) removeWorkspaceMember(rawWorkspaceID, rawMemberID string) response {
	workspaceID, workspaceErr := strconv.ParseInt(rawWorkspaceID, 10, 64)
	memberID, memberErr := strconv.ParseInt(rawMemberID, 10, 64)
	if workspaceErr != nil || memberErr != nil {
		fail(404, "Workspace member not found.")
	}
	return q.transaction(func() response {
		workspace := q.lockWorkspace(workspaceID)
		if memberID == number(workspace["user_id"]) {
			next := q.one(`DELETE FROM workspace_invitations WHERE id=(
				SELECT id FROM workspace_invitations WHERE workspace_id=? AND status='accepted'
				ORDER BY id LIMIT 1) RETURNING invitee_id`, workspaceID)
			if next == nil {
				fail(409, "You can leave once another person joins the workspace.")
			}
			q.exec("UPDATE workspaces SET user_id=? WHERE id=?", next["invitee_id"], workspaceID)
		} else if q.one(`DELETE FROM workspace_invitations WHERE workspace_id=? AND invitee_id=?
			AND status='accepted' RETURNING id`, workspaceID, memberID) == nil {
			fail(404, "Workspace member not found.")
		}
		if memberID != q.user {
			return q.workspaceMembers(rawWorkspaceID)
		}
		workspaces := q.workspaces()
		var next object
		if len(workspaces) > 0 {
			next = workspaces[0]
		}
		return q.snapshot(workspaces, next)
	})
}

// Lock before checking access so concurrent membership changes see the latest roster.
func (q *request) lockWorkspace(id int64) object {
	if q.one("SELECT id FROM workspaces WHERE id=? FOR UPDATE", id) == nil {
		fail(404, "Workspace not found.")
	}
	workspace := q.one("SELECT w.* FROM workspaces w WHERE w.id=? AND "+workspaceAccess, id, q.user, q.user)
	if workspace == nil {
		fail(404, "Workspace not found.")
	}
	return workspace
}
