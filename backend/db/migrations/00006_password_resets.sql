-- +goose Up
CREATE TABLE password_resets (
 user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 code_hash TEXT NOT NULL,
 requested_at BIGINT NOT NULL,
 expires_at BIGINT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 grant_hash VARCHAR(64) UNIQUE
);

-- +goose Down
DROP TABLE password_resets;
