package main

import (
	"altitude/backend/internal/store"
	"context"
	"log/slog"
	"time"
)

func nextCleanupMidnight(now time.Time, zone *time.Location) time.Time {
	year, month, day := now.In(zone).Date()
	return time.Date(year, month, day+1, 0, 0, 0, 0, zone)
}

func runCompletedTaskCleanup(ctx context.Context, s *store.Store, zone *time.Location) {
	for {
		midnight := nextCleanupMidnight(time.Now(), zone)
		timer := time.NewTimer(time.Until(midnight))
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
		cleanup, cancel := context.WithTimeout(ctx, 30*time.Second)
		err := s.DeleteExpiredCompletedTasks(cleanup, midnight)
		cancel()
		if err != nil && ctx.Err() == nil {
			slog.Error("could not remove expired completed tasks", "error", err)
		}
	}
}
