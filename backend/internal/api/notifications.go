package api

import "strconv"

const notificationVisibility = `n.recipient_id=? AND
	(n.kind='workspace_invited' OR ` + workspaceAccess + `)`

func (q *request) notifications(path string) response {
	if path == "notifications" && q.r.Method == "GET" {
		return response{q.rows(`SELECT n.id,n.kind,n.created_at,n.read_at,n.task_title,
			w.name AS workspace_name, actor.name AS actor_name,
			COALESCE(i.status='pending',FALSE) AS invitation_pending
			FROM notifications n JOIN workspaces w ON w.id=n.workspace_id
			LEFT JOIN users actor ON actor.id=n.actor_id
			LEFT JOIN workspace_invitations i ON i.id=n.invitation_id
			WHERE `+notificationVisibility+`
			ORDER BY (n.read_at IS NULL) DESC,n.created_at DESC,n.id DESC LIMIT 50`,
			q.user, q.user, q.user), 200}
	}
	const prefix = "notifications/"
	if q.r.Method == "PATCH" && len(path) > len(prefix) && path[:len(prefix)] == prefix {
		id, err := strconv.ParseInt(path[len(prefix):], 10, 64)
		if err == nil && id > 0 && q.exec(`UPDATE notifications n
			SET read_at=COALESCE(n.read_at, EXTRACT(EPOCH FROM NOW())::BIGINT)
			FROM workspaces w WHERE w.id=n.workspace_id AND n.id=? AND `+notificationVisibility,
			id, q.user, q.user, q.user) > 0 {
			return response{nil, 204}
		}
	}
	fail(404, "Not found.")
	return response{}
}

func (q *request) notifyTaskCompleted(task object) {
	q.exec(`INSERT INTO notifications(recipient_id,workspace_id,actor_id,kind,task_title)
		SELECT member.id, w.id, ?, 'task_completed', ? FROM workspaces w
		CROSS JOIN LATERAL (
			SELECT w.user_id AS id
			UNION
			SELECT i.invitee_id FROM workspace_invitations i
			WHERE i.workspace_id=w.id AND i.status='accepted'
		) member
		WHERE w.id=? AND member.id<>?`, q.user, task["title"], q.workspace, q.user)
}

func (q *request) notifyWorkspaceInvited(id any) {
	q.exec(`INSERT INTO notifications(recipient_id,workspace_id,actor_id,kind,invitation_id)
		SELECT invitee_id,workspace_id,inviter_id,'workspace_invited',id
		FROM workspace_invitations WHERE id=?
		ON CONFLICT (invitation_id) DO UPDATE SET actor_id=EXCLUDED.actor_id,
		created_at=EXCLUDED.created_at,read_at=NULL`, id)
}
