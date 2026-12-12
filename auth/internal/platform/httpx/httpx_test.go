package httpx_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/platform/httpx"
)

func ok(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) }

func TestRequestID_AcceptsSafeHeaderAndEchoes(t *testing.T) {
	var seen string
	h := httpx.RequestID(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = httpx.RequestIDFrom(r.Context())
	}))
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("X-Request-ID", "abc-123_x.y")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	require.Equal(t, "abc-123_x.y", seen)
	require.Equal(t, "abc-123_x.y", rec.Header().Get("X-Request-ID"))
}

func TestRequestID_ReplacesUnsafeHeader(t *testing.T) {
	for _, bad := range []string{"has space", strings.Repeat("a", 65), "new\nline", ""} {
		var seen string
		h := httpx.RequestID(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			seen = httpx.RequestIDFrom(r.Context())
		}))
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.Header.Set("X-Request-ID", bad)
		h.ServeHTTP(httptest.NewRecorder(), req)
		id, err := uuid.Parse(seen)
		require.NoError(t, err, "input %q", bad)
		require.Equal(t, uuid.Version(7), id.Version())
	}
}

func TestAccessLog_NeverLogsQuery(t *testing.T) {
	var buf bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&buf, nil))
	h := httpx.Chain(http.HandlerFunc(ok), httpx.RequestID, httpx.AccessLog(logger))
	h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/callback/github?code=secret-code&state=s", nil))

	var line map[string]any
	require.NoError(t, json.Unmarshal(buf.Bytes(), &line))
	require.NotContains(t, buf.String(), "secret-code")
	require.Equal(t, "/callback/github", line["path"])
	require.EqualValues(t, 200, line["status"])
	require.NotEmpty(t, line["request_id"])
}

func TestAccessLog_IncludesSubjectWhenSet(t *testing.T) {
	var buf bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&buf, nil))
	h := httpx.Chain(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		httpx.SetSubject(r.Context(), "user-1")
	}), httpx.RequestID, httpx.AccessLog(logger))
	h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/v1/me", nil))
	require.Contains(t, buf.String(), `"sub":"user-1"`)
}

func TestRecover_Returns500Problem(t *testing.T) {
	var buf bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&buf, nil))
	h := httpx.Chain(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { panic("boom") }),
		httpx.RequestID, httpx.Recover(logger))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	require.Equal(t, http.StatusInternalServerError, rec.Code)
	require.Equal(t, "application/problem+json", rec.Header().Get("Content-Type"))
	require.Contains(t, buf.String(), "boom")
	require.NotContains(t, rec.Body.String(), "boom")
}

func TestWriteProblem_RFC9457Shape(t *testing.T) {
	rec := httptest.NewRecorder()
	httpx.WriteProblem(rec, httptest.NewRequest(http.MethodGet, "/v1/me", nil), http.StatusForbidden, "insufficient-scope", "Insufficient scope", "needs account")
	var body map[string]any
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &body))
	require.Equal(t, "https://auth.sayedstack.com/problems/insufficient-scope", body["type"])
	require.Equal(t, "Insufficient scope", body["title"])
	require.EqualValues(t, 403, body["status"])
	require.Equal(t, "needs account", body["detail"])
	require.Equal(t, "/v1/me", body["instance"])
}

func TestHealth_200(t *testing.T) {
	rec := httptest.NewRecorder()
	httpx.Health().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/health", nil))
	require.Equal(t, http.StatusOK, rec.Code)
	require.JSONEq(t, `{"status":"ok"}`, rec.Body.String())
}

func TestReady_503WhenCheckFails(t *testing.T) {
	rec := httptest.NewRecorder()
	httpx.Ready(func(context.Context) error { return errors.New("db down") }).
		ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/ready", nil))
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.NotContains(t, rec.Body.String(), "db down")
}

func TestReady_200WhenCheckPasses(t *testing.T) {
	rec := httptest.NewRecorder()
	httpx.Ready(func(context.Context) error { return nil }).
		ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/ready", nil))
	require.Equal(t, http.StatusOK, rec.Code)
}

func TestNoStore_SetsCacheHeaders(t *testing.T) {
	rec := httptest.NewRecorder()
	httpx.NoStore(http.HandlerFunc(ok)).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	require.Equal(t, "no-store", rec.Header().Get("Cache-Control"))
	require.Equal(t, "no-cache", rec.Header().Get("Pragma"))
}

func TestSecurityHeaders_SetOnEveryResponse(t *testing.T) {
	rec := httptest.NewRecorder()
	httpx.SecurityHeaders(http.HandlerFunc(ok)).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/callback/github?code=x", nil))
	require.Equal(t, "nosniff", rec.Header().Get("X-Content-Type-Options"))
	// Callback URLs carry authorization codes; no Referer may repeat them.
	require.Equal(t, "no-referrer", rec.Header().Get("Referrer-Policy"))
}

// Routes registered through a CrossOriginRouter get the CORS middleware,
// including a preflight route for their path; other routes do not.
func TestCrossOriginRouter_WrapsOnlyItsRoutesAndAddsPreflight(t *testing.T) {
	mux := http.NewServeMux()
	mark := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("X-CORS", "yes")
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
	browser := httpx.CrossOriginRouter(mux, mark)
	browser.Handle("GET /v1/me", http.HandlerFunc(ok))
	browser.Handle("DELETE /v1/me", http.HandlerFunc(ok)) // same path: one preflight route
	mux.Handle("GET /authorize", http.HandlerFunc(ok))

	for _, tc := range []struct {
		method, path, cors string
		status             int
	}{
		{http.MethodGet, "/v1/me", "yes", http.StatusOK},
		{http.MethodDelete, "/v1/me", "yes", http.StatusOK},
		{http.MethodOptions, "/v1/me", "yes", http.StatusNoContent},
		{http.MethodGet, "/authorize", "", http.StatusOK},
	} {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(tc.method, tc.path, nil))
		require.Equal(t, tc.status, rec.Code, tc.method+" "+tc.path)
		require.Equal(t, tc.cors, rec.Header().Get("X-CORS"), tc.method+" "+tc.path)
	}
}
