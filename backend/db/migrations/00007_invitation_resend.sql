-- +goose Up
ALTER TABLE workspace_invitations ADD COLUMN last_resent_at BIGINT;

-- +goose Down
ALTER TABLE workspace_invitations DROP COLUMN last_resent_at;
