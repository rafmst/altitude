package main

import (
	"altitude/backend/internal/api"
	"altitude/backend/internal/store"
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	if err := run(); err != nil {
		slog.Error("API stopped", "error", err)
		os.Exit(1)
	}
}
func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	startup, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	s, err := store.Open(startup, os.Getenv("DATABASE_URL"))
	if err != nil {
		return err
	}
	defer s.Close()
	if err = store.Migrate(startup, s.DB.DB); err != nil {
		return err
	}
	if len(os.Args) > 1 && os.Args[1] == "migrate" {
		return nil
	}
	zoneName := os.Getenv("TASK_CLEANUP_TIMEZONE")
	if zoneName == "" {
		zoneName = "Europe/Oslo"
	}
	cleanupZone, err := time.LoadLocation(zoneName)
	if err != nil {
		return fmt.Errorf("invalid TASK_CLEANUP_TIMEZONE %q: %w", zoneName, err)
	}
	if err = api.StartAndroidPush(ctx, s.DB, os.Getenv("FCM_CREDENTIALS_FILE")); err != nil {
		return err
	}
	go runCompletedTaskCleanup(ctx, s, cleanupZone)
	addr := os.Getenv("HTTP_ADDR")
	if addr == "" {
		addr = ":8080"
	}
	server := &http.Server{Addr: addr, Handler: api.New(s.DB), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	done := make(chan error, 1)
	go func() { slog.Info("API listening", "address", addr); done <- server.ListenAndServe() }()
	select {
	case err := <-done:
		if err == http.ErrServerClosed {
			return nil
		}
		return err
	case <-ctx.Done():
		shutdown, c := context.WithTimeout(context.Background(), 10*time.Second)
		defer c()
		return server.Shutdown(shutdown)
	}
}
