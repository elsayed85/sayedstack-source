package app

import (
	"context"
	"time"
)

const (
	jobInterval     = 15 * time.Second
	cleanupInterval = time.Hour
)

// RunWorkers delivers deletion jobs and cleans expired rows until ctx ends.
// One in-process loop is enough on a single instance; SKIP LOCKED keeps it
// correct if a second instance ever runs.
func (a *App) RunWorkers(ctx context.Context) {
	jobs := time.NewTicker(jobInterval)
	defer jobs.Stop()
	cleanup := time.NewTicker(cleanupInterval)
	defer cleanup.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-jobs.C:
			if n, err := a.worker.RunOnce(ctx); err != nil && ctx.Err() == nil {
				a.logger.Error("deletion worker failed", "error", err)
			} else if n > 0 {
				a.logger.Info("deletion hooks delivered", "count", n)
			}
		case <-cleanup.C:
			if n, err := a.grants.Purge(ctx); err != nil && ctx.Err() == nil {
				a.logger.Error("cleanup failed", "error", err)
			} else if n > 0 {
				a.logger.Info("expired rows removed", "count", n)
			}
		}
	}
}
