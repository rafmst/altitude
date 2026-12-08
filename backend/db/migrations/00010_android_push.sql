-- +goose Up
CREATE TABLE android_push_devices (
 registration_id TEXT PRIMARY KEY,
 token TEXT NOT NULL UNIQUE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '30 days'
);
CREATE INDEX android_push_devices_user ON android_push_devices(user_id);

CREATE TABLE android_push_queue (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 notification_id BIGINT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
 registration_id TEXT NOT NULL REFERENCES android_push_devices(registration_id) ON DELETE CASCADE,
 attempts INTEGER NOT NULL DEFAULT 0,
 next_attempt TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE (notification_id, registration_id)
);
CREATE INDEX android_push_queue_pending ON android_push_queue(next_attempt, id);
CREATE INDEX android_push_queue_device ON android_push_queue(registration_id);

-- +goose Down
DROP TABLE android_push_queue;
DROP TABLE android_push_devices;
