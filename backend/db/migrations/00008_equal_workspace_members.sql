-- +goose Up
ALTER TABLE lists DROP CONSTRAINT lists_workspace_id_user_id_fkey;
ALTER TABLE lists ADD FOREIGN KEY (workspace_id, user_id)
    REFERENCES workspaces(id, user_id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE workspace_invitations ADD COLUMN inviter_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
UPDATE workspace_invitations i SET inviter_id=w.user_id FROM workspaces w WHERE i.workspace_id=w.id;

-- +goose Down
ALTER TABLE workspace_invitations DROP COLUMN inviter_id;
ALTER TABLE lists DROP CONSTRAINT lists_workspace_id_user_id_fkey;
ALTER TABLE lists ADD FOREIGN KEY (workspace_id, user_id)
    REFERENCES workspaces(id, user_id) ON DELETE CASCADE;
