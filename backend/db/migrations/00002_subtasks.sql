-- +goose Up
ALTER TABLE tasks ADD COLUMN parent_id BIGINT REFERENCES tasks(id) ON DELETE CASCADE;
ALTER TABLE tasks ADD CONSTRAINT tasks_not_own_parent CHECK (parent_id <> id);
CREATE INDEX tasks_parent ON tasks(parent_id);
-- +goose Down
ALTER TABLE tasks DROP COLUMN parent_id;
