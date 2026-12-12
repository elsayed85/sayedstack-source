package github_test

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/identity/adapters/github"
	"github.com/elsayed85/sayedstack-auth/internal/identity/domain"
)

type fakeGitHub struct {
	*httptest.Server
	gotVerifier string
	userStatus  int
	userBody    string
}

func newFakeGitHub(t *testing.T) *fakeGitHub {
	f := &fakeGitHub{userStatus: http.StatusOK,
		userBody: `{"id": 7, "login": "octo", "name": null, "avatar_url": "https://avatars.githubusercontent.com/u/7"}`}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /login/oauth/access_token", func(w http.ResponseWriter, r *http.Request) {
		require.NoError(t, r.ParseForm())
		require.Equal(t, "the-code", r.PostForm.Get("code"))
		f.gotVerifier = r.PostForm.Get("code_verifier")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{"access_token": "gho_x", "token_type": "bearer"})
	})
	mux.HandleFunc("GET /user", func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, "Bearer gho_x", r.Header.Get("Authorization"))
		require.Equal(t, "application/vnd.github+json", r.Header.Get("Accept"))
		w.WriteHeader(f.userStatus)
		_, _ = w.Write([]byte(f.userBody))
	})
	f.Server = httptest.NewServer(mux)
	t.Cleanup(f.Close)
	return f
}

func endpoints(f *fakeGitHub) github.Endpoints {
	return github.Endpoints{AuthURL: f.URL + "/login/oauth/authorize", TokenURL: f.URL + "/login/oauth/access_token", APIURL: f.URL}
}

func TestAuthCodeURL_UsesPKCEAndNoScopes(t *testing.T) {
	p := github.New("cid", "secret", "https://auth.sayedstack.com/callback/github", github.DefaultEndpoints)
	u, err := url.Parse(p.AuthCodeURL("st", "verifier-verifier-verifier-verifier-verifier"))
	require.NoError(t, err)
	q := u.Query()
	require.Equal(t, "https://github.com/login/oauth/authorize", u.Scheme+"://"+u.Host+u.Path)
	require.Equal(t, "cid", q.Get("client_id"))
	require.Equal(t, "st", q.Get("state"))
	require.Equal(t, "https://auth.sayedstack.com/callback/github", q.Get("redirect_uri"))
	require.Equal(t, "S256", q.Get("code_challenge_method"))
	sum := sha256.Sum256([]byte("verifier-verifier-verifier-verifier-verifier"))
	require.Equal(t, base64.RawURLEncoding.EncodeToString(sum[:]), q.Get("code_challenge"))
	require.Empty(t, q.Get("scope"), "public profile needs no GitHub scopes")
}

func TestExchange_SendsVerifierAndReadsProfile(t *testing.T) {
	f := newFakeGitHub(t)
	p := github.New("cid", "secret", "https://auth.sayedstack.com/callback/github", endpoints(f))
	prof, err := p.Exchange(context.Background(), "the-code", "the-verifier")
	require.NoError(t, err)
	require.Equal(t, "the-verifier", f.gotVerifier)
	require.Equal(t, domain.Identity{Subject: "7", Login: "octo", Name: "", AvatarURL: "https://avatars.githubusercontent.com/u/7"}, prof)
}

func TestExchange_ErrorOnNon200User(t *testing.T) {
	f := newFakeGitHub(t)
	f.userStatus = http.StatusUnauthorized
	p := github.New("cid", "secret", "https://x/callback/github", endpoints(f))
	_, err := p.Exchange(context.Background(), "the-code", "v")
	require.ErrorContains(t, err, "401")
}

func TestExchange_RejectsProfileWithoutID(t *testing.T) {
	f := newFakeGitHub(t)
	f.userBody = `{"login": "octo"}`
	p := github.New("cid", "secret", "https://x/callback/github", endpoints(f))
	_, err := p.Exchange(context.Background(), "the-code", "v")
	require.Error(t, err)
}
