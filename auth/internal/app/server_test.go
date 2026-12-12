package app_test

import (
	"context"
	"io"
	"log/slog"
	"net"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/app"
)

func freeAddr(t *testing.T) string {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	require.NoError(t, err)
	addr := l.Addr().String()
	require.NoError(t, l.Close())
	return addr
}

func TestServe_StopsGracefullyWhenContextEnds(t *testing.T) {
	addr := freeAddr(t)
	ctx, cancel := context.WithCancel(context.Background())
	entered, release := make(chan struct{}), make(chan struct{})
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(entered)
		<-release // an in-flight request when shutdown begins
		w.WriteHeader(http.StatusTeapot)
	})

	done := make(chan error, 1)
	go func() { done <- app.Serve(ctx, addr, handler, slog.New(slog.NewTextHandler(io.Discard, nil))) }()
	require.Eventually(t, func() bool {
		c, err := net.Dial("tcp", addr)
		if err == nil {
			_ = c.Close()
		}
		return err == nil
	}, 2*time.Second, 10*time.Millisecond)

	resp := make(chan int, 1)
	go func() {
		r, err := http.Get("http://" + addr + "/")
		if err == nil {
			resp <- r.StatusCode
			_ = r.Body.Close()
		}
	}()
	<-entered
	cancel()
	// Shutdown has begun once the listener refuses new connections.
	require.Eventually(t, func() bool {
		c, err := net.Dial("tcp", addr)
		if err == nil {
			_ = c.Close()
		}
		return err != nil
	}, 2*time.Second, 10*time.Millisecond)
	close(release)

	require.Equal(t, http.StatusTeapot, <-resp, "in-flight request must finish")
	require.NoError(t, <-done)
}

func TestHealthcheck(t *testing.T) {
	addr := freeAddr(t)
	srv := &http.Server{Addr: addr, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/health" {
			w.WriteHeader(http.StatusOK)
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}), ReadHeaderTimeout: time.Second}
	go func() { _ = srv.ListenAndServe() }()
	t.Cleanup(func() { _ = srv.Close() })
	require.Eventually(t, func() bool { return app.Healthcheck("http://"+addr+"/health") == nil }, 2*time.Second, 10*time.Millisecond)
	require.Error(t, app.Healthcheck("http://"+addr+"/missing"))
}

func TestHealthURL_FollowsListenAddress(t *testing.T) {
	require.Equal(t, "http://127.0.0.1:8080/health", app.HealthURL(":8080"))
	require.Equal(t, "http://127.0.0.1:9000/health", app.HealthURL("0.0.0.0:9000"))
	require.Equal(t, "http://127.0.0.1:9000/health", app.HealthURL("[::]:9000"))
	require.Equal(t, "http://10.0.0.5:9000/health", app.HealthURL("10.0.0.5:9000"))
}
