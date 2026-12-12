package httpapi

import (
	"context"
	"errors"
	"mime"
	"net/http"
	"slices"

	oauthapp "github.com/elsayed85/sayedstack-auth/internal/oauth/app"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
	"github.com/elsayed85/sayedstack-auth/internal/platform/httpx"
)

// TokenFlow is the use-case port behind /token, /revoke and /logout.
type TokenFlow interface {
	ExchangeCode(ctx context.Context, in oauthapp.ExchangeInput) (oauthapp.TokenResult, error)
	Refresh(ctx context.Context, clientID, refreshToken string) (oauthapp.TokenResult, error)
	Revoke(ctx context.Context, clientID, token string) error
	Logout(ctx context.Context, sessionToken string) error
}

// ClientRegistry finds clients and lists them (logout clears every client's cookie).
type ClientRegistry interface {
	Get(id string) (domain.Client, bool)
	All() []domain.Client
	AllOrigins() []string
}

// TokenHandlers serves /token, /revoke and /logout.
type TokenHandlers struct {
	flow    TokenFlow
	clients ClientRegistry
	cookies Cookies
	clock   clock.Clock
}

// NewTokenHandlers wires the handlers.
func NewTokenHandlers(flow TokenFlow, clients ClientRegistry, cookies Cookies, clk clock.Clock) *TokenHandlers {
	return &TokenHandlers{flow: flow, clients: clients, cookies: cookies, clock: clk}
}

// Register adds the routes to mux.
func (h *TokenHandlers) Register(mux httpx.Router) {
	mux.Handle("POST /token", httpx.NoStore(http.HandlerFunc(h.token)))
	mux.Handle("POST /revoke", httpx.NoStore(http.HandlerFunc(h.revoke)))
	mux.Handle("POST /logout", httpx.NoStore(http.HandlerFunc(h.logout)))
}

const maxFormBytes = 16 << 10

type tokenResponse struct {
	AccessToken  string `json:"access_token"`
	TokenType    string `json:"token_type"`
	ExpiresIn    int    `json:"expires_in"`
	Scope        string `json:"scope"`
	RefreshToken string `json:"refresh_token,omitempty"`
}

func writeOAuthError(w http.ResponseWriter, status int, code, desc string) {
	httpx.WriteJSON(w, status, map[string]string{"error": code, "error_description": desc})
}

// parseForm accepts only application/x-www-form-urlencoded bodies with no
// repeated parameters (RFC 6749 §3.2).
func parseForm(w http.ResponseWriter, r *http.Request) bool {
	mt, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if mt != "application/x-www-form-urlencoded" {
		writeOAuthError(w, http.StatusBadRequest, domain.ErrCodeInvalidRequest, "The body must be application/x-www-form-urlencoded.")
		return false
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxFormBytes)
	if err := r.ParseForm(); err != nil {
		writeOAuthError(w, http.StatusBadRequest, domain.ErrCodeInvalidRequest, "The body could not be parsed.")
		return false
	}
	for name, values := range r.PostForm {
		if len(values) > 1 {
			writeOAuthError(w, http.StatusBadRequest, domain.ErrCodeInvalidRequest, "The "+name+" parameter is repeated.")
			return false
		}
	}
	return true
}

// isBrowserClient: clients with allowed origins are browser apps. They get
// refresh tokens in HttpOnly cookies and must send an allowed Origin, which
// stops a sibling page from driving these cookie-authenticated endpoints.
func isBrowserClient(c domain.Client) bool { return len(c.AllowedOrigins) > 0 }

func (h *TokenHandlers) clientFor(w http.ResponseWriter, r *http.Request) (domain.Client, bool) {
	c, ok := h.clients.Get(r.PostForm.Get("client_id"))
	if !ok {
		writeOAuthError(w, http.StatusUnauthorized, domain.ErrCodeInvalidClient, "Unknown client.")
		return domain.Client{}, false
	}
	if isBrowserClient(c) && !c.AllowsOrigin(r.Header.Get("Origin")) {
		writeOAuthError(w, http.StatusForbidden, domain.ErrCodeInvalidRequest, "This origin may not use this client.")
		return domain.Client{}, false
	}
	return c, true
}

func (h *TokenHandlers) token(w http.ResponseWriter, r *http.Request) {
	if !parseForm(w, r) {
		return
	}
	client, ok := h.clientFor(w, r)
	if !ok {
		return
	}
	var res oauthapp.TokenResult
	var err error
	grant := r.PostForm.Get("grant_type")
	switch grant {
	case "authorization_code":
		res, err = h.flow.ExchangeCode(r.Context(), oauthapp.ExchangeInput{
			ClientID: client.ID, Code: r.PostForm.Get("code"),
			RedirectURI: r.PostForm.Get("redirect_uri"), Verifier: r.PostForm.Get("code_verifier"),
		})
	case "refresh_token":
		tok := r.PostForm.Get("refresh_token")
		if isBrowserClient(client) {
			tok = h.cookies.Refresh(r, client)
		}
		res, err = h.flow.Refresh(r.Context(), client.ID, tok)
	default:
		writeOAuthError(w, http.StatusBadRequest, domain.ErrCodeUnsupportedGrantType, "Supported grant types: authorization_code, refresh_token.")
		return
	}
	if err != nil {
		var oe *domain.OAuthError
		if errors.As(err, &oe) {
			if grant == "refresh_token" && oe.Code == domain.ErrCodeInvalidGrant && isBrowserClient(client) {
				h.cookies.ClearRefresh(w, client)
			}
			status := http.StatusBadRequest
			if oe.Code == domain.ErrCodeInvalidClient {
				status = http.StatusUnauthorized
			}
			writeOAuthError(w, status, oe.Code, oe.Description)
			return
		}
		httpx.LoggerFrom(r.Context()).Error("token request failed", "error", err, "grant_type", grant)
		writeOAuthError(w, http.StatusInternalServerError, domain.ErrCodeServerError, "Please try again.")
		return
	}

	body := tokenResponse{AccessToken: res.AccessToken, TokenType: "Bearer", ExpiresIn: res.ExpiresIn, Scope: res.Scope.String()}
	if isBrowserClient(client) {
		h.cookies.SetRefresh(w, client, res.RefreshToken, res.RefreshExpiresAt.Sub(h.clock.Now()))
	} else {
		body.RefreshToken = res.RefreshToken
	}
	httpx.WriteJSON(w, http.StatusOK, body)
}

func (h *TokenHandlers) revoke(w http.ResponseWriter, r *http.Request) {
	if !parseForm(w, r) {
		return
	}
	client, ok := h.clientFor(w, r)
	if !ok {
		return
	}
	tok := r.PostForm.Get("token")
	if tok == "" && isBrowserClient(client) {
		tok = h.cookies.Refresh(r, client)
	}
	if err := h.flow.Revoke(r.Context(), client.ID, tok); err != nil {
		httpx.LoggerFrom(r.Context()).Error("revocation failed", "error", err)
		writeOAuthError(w, http.StatusInternalServerError, domain.ErrCodeServerError, "Please try again.")
		return
	}
	if isBrowserClient(client) {
		h.cookies.ClearRefresh(w, client)
	}
	w.WriteHeader(http.StatusOK)
}

// logout ends the Auth session and every refresh token this browser holds.
func (h *TokenHandlers) logout(w http.ResponseWriter, r *http.Request) {
	if !slices.Contains(h.clients.AllOrigins(), r.Header.Get("Origin")) {
		writeOAuthError(w, http.StatusForbidden, domain.ErrCodeInvalidRequest, "This origin may not log out.")
		return
	}
	ctx := r.Context()
	if err := h.flow.Logout(ctx, h.cookies.Session(r)); err != nil {
		httpx.LoggerFrom(ctx).Error("logout failed", "error", err)
		writeOAuthError(w, http.StatusInternalServerError, domain.ErrCodeServerError, "Please try again.")
		return
	}
	clients := h.clients.All()
	for _, c := range clients {
		if tok := h.cookies.Refresh(r, c); tok != "" {
			if err := h.flow.Revoke(ctx, c.ID, tok); err != nil {
				httpx.LoggerFrom(ctx).Error("logout revocation failed", "error", err, "client_id", c.ID)
			}
		}
	}
	h.cookies.ClearAll(w, clients)
	w.WriteHeader(http.StatusNoContent)
}
