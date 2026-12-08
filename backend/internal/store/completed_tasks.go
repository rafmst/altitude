package store

import (
	"context"
	"time"
)

func (s *Store) DeleteExpiredCompletedTasks(ctx context.Context, midnight time.Time) error {
	tx, err := s.DB.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	// Prevent a concurrent subtask insert or reopen from racing the cascading delete.
	if _, err = tx.ExecContext(ctx, "LOCK TABLE tasks IN SHARE ROW EXCLUSIVE MODE"); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `DELETE FROM tasks AS task
		WHERE task.status='Done' AND task.completed_at<$1
		AND NOT EXISTS (
			SELECT 1 FROM tasks AS child
			WHERE child.parent_id=task.id AND
				(child.status<>'Done' OR child.completed_at IS NULL OR child.completed_at>=$1)
		)`, midnight.Add(-24*time.Hour))
	if err != nil {
		return err
	}
	return tx.Commit()
}
