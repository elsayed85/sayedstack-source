// Package pgtest gives integration tests a real PostgreSQL 17. One container
// starts per test binary; each test gets its own database cloned from a
// migrated template, so tests are isolated and can run in parallel.
package pgtest

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/testcontainers/testcontainers-go"
	tcpostgres "github.com/testcontainers/testcontainers-go/modules/postgres"
	"github.com/testcontainers/testcontainers-go/wait"

	"github.com/elsayed85/sayedstack-auth/internal/platform/database"
)

const templateDB = "auth_template"

var (
	once    sync.Once
	baseURL string // connection URL with a %s placeholder for the database
	admin   *pgxpool.Pool
	initErr error
	counter int
	mu      sync.Mutex
)

// useActiveDockerContext points testcontainers at the active Docker context
// (Colima, OrbStack, Docker Desktop) when DOCKER_HOST is not set, so a plain
// `go test ./...` works on any developer machine.
func useActiveDockerContext() {
	if os.Getenv("DOCKER_HOST") != "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}").Output()
	host := strings.TrimSpace(string(out))
	if err != nil || host == "" || host == "unix:///var/run/docker.sock" {
		return
	}
	_ = os.Setenv("DOCKER_HOST", host)
	if os.Getenv("TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE") == "" {
		// Inside the VM the socket is at the standard path.
		_ = os.Setenv("TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE", "/var/run/docker.sock")
	}
}

func start() {
	useActiveDockerContext()
	ctx := context.Background()
	c, err := tcpostgres.Run(ctx, "postgres:17-alpine",
		tcpostgres.WithDatabase("postgres"),
		tcpostgres.WithUsername("test"),
		tcpostgres.WithPassword("test"),
		testcontainers.WithWaitStrategy(wait.ForLog("database system is ready to accept connections").
			WithOccurrence(2).WithStartupTimeout(60*time.Second)),
	)
	if err != nil {
		initErr = fmt.Errorf("start postgres container: %w", err)
		return
	}
	url, err := c.ConnectionString(ctx, "sslmode=disable")
	if err != nil {
		initErr = err
		return
	}
	baseURL = strings.Replace(url, "/postgres?", "/%s?", 1)
	admin, err = pgxpool.New(ctx, fmt.Sprintf(baseURL, "postgres"))
	if err != nil {
		initErr = err
		return
	}
	if _, err = admin.Exec(ctx, "CREATE DATABASE "+templateDB); err != nil {
		initErr = err
		return
	}
	tpl, err := pgxpool.New(ctx, fmt.Sprintf(baseURL, templateDB))
	if err != nil {
		initErr = err
		return
	}
	defer tpl.Close()
	initErr = database.Migrate(ctx, tpl, "up")
}

// createDB makes a fresh database from template and returns its URL.
func createDB(t *testing.T, template string) string {
	t.Helper()
	if testing.Short() {
		t.Skip("integration test: needs Docker (run without -short)")
	}
	once.Do(start)
	if initErr != nil {
		t.Fatalf("pgtest: %v", initErr)
	}
	mu.Lock()
	counter++
	name := fmt.Sprintf("t_%d_%d", time.Now().UnixNano(), counter)
	mu.Unlock()

	ctx := context.Background()
	if _, err := admin.Exec(ctx, fmt.Sprintf("CREATE DATABASE %s TEMPLATE %s", name, template)); err != nil {
		t.Fatalf("pgtest: create database: %v", err)
	}
	t.Cleanup(func() {
		_, _ = admin.Exec(context.Background(), "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)")
	})
	return fmt.Sprintf(baseURL, name)
}

func newDB(t *testing.T, template string) *pgxpool.Pool {
	t.Helper()
	pool, err := pgxpool.New(context.Background(), createDB(t, template))
	if err != nil {
		t.Fatalf("pgtest: connect: %v", err)
	}
	t.Cleanup(pool.Close) // runs before the database is dropped
	return pool
}

// NewURL returns the URL of a fresh, fully migrated database, for code that
// opens its own pool (the composition root in end-to-end tests).
func NewURL(t *testing.T) string { return createDB(t, templateDB) }

// New returns a pool on a fresh, fully migrated database.
func New(t *testing.T) *pgxpool.Pool { return newDB(t, templateDB) }

// NewEmpty returns a pool on a fresh database with no migrations applied.
func NewEmpty(t *testing.T) *pgxpool.Pool { return newDB(t, "template0") }
