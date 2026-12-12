// Command auth is the SayedStack authorization server.
//
//	auth serve                 run the HTTP server and background workers
//	auth migrate up|down|status apply database migrations
//	auth keygen                print a new ES256 signing key (PKCS#8 PEM)
//	auth healthcheck           exit 0 if the local /health answers 200
package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/elsayed85/sayedstack-auth/internal/app"
	"github.com/elsayed85/sayedstack-auth/internal/keys"
	"github.com/elsayed85/sayedstack-auth/internal/platform/config"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database"
)

func main() {
	os.Exit(run(os.Args[1:]))
}

func run(args []string) int {
	if len(args) == 0 {
		args = []string{"serve"}
	}
	switch args[0] {
	case "healthcheck":
		addr := os.Getenv("HTTP_ADDR")
		if addr == "" {
			addr = config.DefaultHTTPAddr
		}
		if err := app.Healthcheck(app.HealthURL(addr)); err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
		return 0
	case "keygen":
		pemBytes, err := keys.Generate()
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
		_, _ = os.Stdout.Write(pemBytes)
		return 0
	case "migrate":
		direction := "up"
		if len(args) > 1 {
			direction = args[1]
		}
		return withDatabase(func(ctx context.Context, pool *pgxpool.Pool) error {
			return database.Migrate(ctx, pool, direction)
		})
	case "serve":
		return withConfig(func(ctx context.Context, cfg config.Config, logger *slog.Logger) error {
			return app.Run(ctx, cfg, logger)
		})
	default:
		fmt.Fprintf(os.Stderr, "unknown command %q (want serve, migrate, keygen or healthcheck)\n", args[0])
		return 2
	}
}

// withDatabase needs only DATABASE_URL, so the migrate container does not
// require the signing key or GitHub secrets.
func withDatabase(fn func(context.Context, *pgxpool.Pool) error) int {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		fmt.Fprintln(os.Stderr, "DATABASE_URL is required")
		return 1
	}
	pool, err := database.Open(ctx, url)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	defer pool.Close()
	if err := fn(ctx, pool); err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	return 0
}

func withConfig(fn func(context.Context, config.Config, *slog.Logger) error) int {
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: cfg.LogLevel}))
	slog.SetDefault(logger)
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	if err := fn(ctx, cfg, logger); err != nil {
		logger.Error("exiting", "error", err)
		return 1
	}
	return 0
}
