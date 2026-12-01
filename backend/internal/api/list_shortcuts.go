package api

const shortcutListFields = `l.id, l.name, l.color, l.icon, l.workspace_id, w.name AS workspace_name`

func (q *request) listShortcuts() []object {
	return q.rows(`SELECT `+shortcutListFields+`
		FROM list_shortcuts s
		JOIN lists l ON l.id = s.list_id
		JOIN workspaces w ON w.id = l.workspace_id
		WHERE s.user_id = ? AND `+workspaceAccess+`
		ORDER BY s.position`, q.user, q.user, q.user)
}

func (q *request) shortcutChoices() response {
	// Include the saved positions in the same read as the catalog so the picker
	// has a consistent view if another client changes shortcuts or deletes a list.
	return response{object{"lists": q.rows(`SELECT `+shortcutListFields+`, s.position AS shortcut_position
		FROM lists l
		JOIN workspaces w ON w.id = l.workspace_id
		LEFT JOIN list_shortcuts s ON s.list_id=l.id AND s.user_id=?
		WHERE `+workspaceAccess+`
		ORDER BY w.id, l.position, l.id`, q.user, q.user, q.user)}, 200}
}

func (q *request) saveListShortcuts() response {
	raw, ok := q.body["list_ids"].([]any)
	if !ok || len(raw) < 1 || len(raw) > 3 {
		fail(422, "Choose one to three lists.")
	}
	ids := make([]int64, 0, len(raw))
	seen := make(map[int64]bool, len(raw))
	for _, value := range raw {
		id := number(value)
		if id < 1 || seen[id] {
			fail(422, "Choose distinct, valid lists.")
		}
		ids = append(ids, id)
		seen[id] = true
	}

	return q.transaction(func() response {
		// Serialize replacements even when the account has no existing shortcuts.
		q.one("SELECT id FROM users WHERE id=? FOR NO KEY UPDATE", q.user)
		for _, id := range ids {
			if q.one(`SELECT l.id FROM lists l JOIN workspaces w ON w.id=l.workspace_id
				WHERE l.id=? AND `+workspaceAccess+` FOR KEY SHARE OF l`, id, q.user, q.user) == nil {
				fail(422, "A selected list is no longer available.")
			}
		}
		q.exec("DELETE FROM list_shortcuts WHERE user_id=?", q.user)
		for i, id := range ids {
			q.exec("INSERT INTO list_shortcuts(user_id,list_id,position) VALUES(?,?,?)", q.user, id, i+1)
		}
		return response{object{"list_shortcuts": q.listShortcuts()}, 200}
	})
}
