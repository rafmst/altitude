-- +goose Up
ALTER TABLE lists ADD CONSTRAINT lists_id_user_id_unique UNIQUE (id, user_id);

CREATE TABLE list_shortcuts (
    user_id BIGINT NOT NULL,
    list_id BIGINT NOT NULL,
    position SMALLINT NOT NULL CHECK (position BETWEEN 1 AND 3),
    PRIMARY KEY (user_id, position),
    UNIQUE (list_id, user_id),
    FOREIGN KEY (list_id, user_id) REFERENCES lists (id, user_id) ON DELETE CASCADE
);

-- +goose Down
DROP TABLE list_shortcuts;
ALTER TABLE lists DROP CONSTRAINT lists_id_user_id_unique;
