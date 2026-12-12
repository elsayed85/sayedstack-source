package app

import (
	"context"
	"log/slog"
	"sync"

	"github.com/elsayed85/sayedstack-auth/internal/platform/config"
)

// Run builds the service from cfg and serves until ctx ends, then waits for
// the background workers to stop before closing the database.
func Run(ctx context.Context, cfg config.Config, logger *slog.Logger) error {
	a, err := New(ctx, cfg, logger)
	if err != nil {
		return err
	}
	defer a.Close()

	workerCtx, stopWorkers := context.WithCancel(ctx)
	var wg sync.WaitGroup
	wg.Go(func() { a.RunWorkers(workerCtx) })
	err = Serve(ctx, cfg.HTTPAddr, a.Handler(), logger)
	stopWorkers()
	wg.Wait()
	return err
}
