package hooks_test

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/account/adapters/hooks"
)

var sub = uuid.MustParse("0193a0f4-0000-7000-8000-000000000001")

func tokenFor(scope string) (string, error) { return "svc-" + scope, nil }

func TestDeleteUser_PostsSubWithServiceToken(t *testing.T) {
	var gotAuth, gotBody, gotType string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, http.MethodPost, r.Method)
		gotAuth, gotType = r.Header.Get("Authorization"), r.Header.Get("Content-Type")
		b, _ := io.ReadAll(r.Body)
		gotBody = string(b)
		w.WriteHeader(http.StatusNoContent)
	}))
	defer srv.Close()

	require.NoError(t, hooks.New(srv.Client(), tokenFor).DeleteUser(context.Background(), srv.URL+"/internal/v1/user-deletions", sub))
	require.Equal(t, "Bearer svc-users:delete", gotAuth)
	require.Equal(t, "application/json", gotType)
	require.JSONEq(t, `{"sub":"`+sub.String()+`"}`, gotBody)
}

func TestDeleteUser_Non2xxIsError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusServiceUnavailable) }))
	defer srv.Close()
	err := hooks.New(srv.Client(), tokenFor).DeleteUser(context.Background(), srv.URL, sub)
	require.ErrorContains(t, err, "503")
}

func TestDeleteUser_UnreachableIsError(t *testing.T) {
	require.Error(t, hooks.New(http.DefaultClient, tokenFor).DeleteUser(context.Background(), "http://127.0.0.1:1/x", sub))
}

func TestExportUser_SubstitutesSubAndReturnsJSON(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "/internal/v1/users/"+sub.String()+"/export", r.URL.Path)
		require.Equal(t, "Bearer svc-users:export", r.Header.Get("Authorization"))
		_ = json.NewEncoder(w).Encode(map[string]any{"questions": []string{}})
	}))
	defer srv.Close()
	got, err := hooks.New(srv.Client(), tokenFor).ExportUser(context.Background(), srv.URL+"/internal/v1/users/{sub}/export", sub)
	require.NoError(t, err)
	require.JSONEq(t, `{"questions":[]}`, string(got))
}

func TestExportUser_RejectsInvalidJSON(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte("<html>")) }))
	defer srv.Close()
	_, err := hooks.New(srv.Client(), tokenFor).ExportUser(context.Background(), srv.URL+"/{sub}", sub)
	require.Error(t, err)
}
