-- +goose Up
ALTER TABLE lists
    ADD COLUMN view_mode TEXT NOT NULL DEFAULT 'list' CHECK (view_mode IN ('list', 'board')),
    ADD COLUMN status_filter TEXT NOT NULL DEFAULT 'all' CHECK (status_filter IN ('all', 'open', 'done')),
    ADD COLUMN task_sort TEXT NOT NULL DEFAULT 'custom' CHECK (task_sort IN ('custom', 'oldest', 'newest', 'az', 'za', 'status', 'priority', 'due_date')),
    ADD COLUMN sort_descending BOOLEAN NOT NULL DEFAULT FALSE;

-- +goose Down
ALTER TABLE lists
    DROP COLUMN sort_descending,
    DROP COLUMN task_sort,
    DROP COLUMN status_filter,
    DROP COLUMN view_mode;
