-- +goose Up
ALTER TABLE tasks ADD COLUMN completed_at TIMESTAMPTZ;
UPDATE tasks SET completed_at=statement_timestamp() WHERE status='Done';

-- +goose StatementBegin
CREATE FUNCTION track_task_completion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status <> 'Done' THEN
        NEW.completed_at := NULL;
    ELSIF TG_OP = 'INSERT' OR OLD.status <> 'Done' THEN
        NEW.completed_at := statement_timestamp();
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER tasks_track_completion
BEFORE INSERT OR UPDATE OF status ON tasks
FOR EACH ROW EXECUTE FUNCTION track_task_completion();

CREATE INDEX tasks_completed_at ON tasks(completed_at) WHERE status='Done';

-- +goose Down
DROP INDEX tasks_completed_at;
DROP TRIGGER tasks_track_completion ON tasks;
DROP FUNCTION track_task_completion();
ALTER TABLE tasks DROP COLUMN completed_at;
