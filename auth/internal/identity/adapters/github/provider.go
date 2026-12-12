// Package github is the GitHub identity provider adapter (OAuth web flow
// with PKCE, then GET /user). The GitHub access token is used once to read
// the profile and then dropped; it is never stored.
package github

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"time"

	"golang.org/x/oauth2"

	"github.com/elsayed85/sayedstack-auth/internal/identity/domain"
)

// ID is GitHub's provider ID: the identities.provider value and the
// /login/github and /callback/github path segment.
const ID = "github"

// DisplayName is how the sign-in page names GitHub.
const DisplayName = "GitHub"

// Endpoints are GitHub's URLs; tests point them at a fake server.
type Endpoints struct {
	AuthURL  string
	TokenURL string
	APIURL   string
}

// DefaultEndpoints are github.com's production endpoints.
var DefaultEndpoints = Endpoints{ //nolint:gosec // G101: public URLs, not credentials
	AuthURL:  "https://github.com/login/oauth/authorize",
	TokenURL: "https://github.com/login/oauth/access_token",
	APIURL:   "https://api.github.com",
}

// Provider implements identity app.ProviderClient for GitHub.
type Provider struct {
	cfg    oauth2.Config
	apiURL string
	http   *http.Client
}

// New returns a GitHub provider. redirectURL is Auth's /callback/github.
func New(clientID, clientSecret, redirectURL string, e Endpoints) *Provider {
	return &Provider{
		cfg: oauth2.Config{
			ClientID:     clientID,
			ClientSecret: clientSecret,
			RedirectURL:  redirectURL,
			Endpoint:     oauth2.Endpoint{AuthURL: e.AuthURL, TokenURL: e.TokenURL, AuthStyle: oauth2.AuthStyleInParams},
			// No scopes: the public profile (id, login, name, avatar) needs none.
		},
		apiURL: e.APIURL,
		http:   &http.Client{Timeout: 10 * time.Second},
	}
}

// AuthCodeURL returns GitHub's authorization URL with PKCE S256.
func (p *Provider) AuthCodeURL(state, verifier string) string {
	return p.cfg.AuthCodeURL(state, oauth2.S256ChallengeOption(verifier))
}

type githubUser struct {
	ID        int64   `json:"id"`
	Login     string  `json:"login"`
	Name      *string `json:"name"`
	AvatarURL string  `json:"avatar_url"`
}

// Exchange trades the code for a GitHub token and reads the user's profile.
func (p *Provider) Exchange(ctx context.Context, code, verifier string) (domain.Identity, error) {
	ctx = context.WithValue(ctx, oauth2.HTTPClient, p.http)
	tok, err := p.cfg.Exchange(ctx, code, oauth2.VerifierOption(verifier))
	if err != nil {
		return domain.Identity{}, fmt.Errorf("github token exchange: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.apiURL+"/user", nil)
	if err != nil {
		return domain.Identity{}, err
	}
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("X-GitHub-Api-Version", "2022-11-28")
	resp, err := p.http.Do(req)
	if err != nil {
		return domain.Identity{}, fmt.Errorf("github user: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return domain.Identity{}, fmt.Errorf("github user: status %d", resp.StatusCode)
	}
	var u githubUser
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&u); err != nil {
		return domain.Identity{}, fmt.Errorf("github user: %w", err)
	}
	if u.ID <= 0 || u.Login == "" {
		return domain.Identity{}, errors.New("github user: profile is missing id or login")
	}
	name := ""
	if u.Name != nil {
		name = *u.Name
	}
	return domain.Identity{Subject: strconv.FormatInt(u.ID, 10), Login: u.Login, Name: name, AvatarURL: u.AvatarURL}, nil
}
