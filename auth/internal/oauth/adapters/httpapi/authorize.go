package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"

	"github.com/google/uuid"

	oauthapp "github.com/elsayed85/sayedstack-auth/internal/oauth/app"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/httpx"
)

// AuthorizeFlow is the use-case port behind these handlers (oauthapp.Authorizer).
type AuthorizeFlow interface {
	Authorize(ctx context.Context, p domain.AuthorizeParams, sessionToken string) (oauthapp.AuthorizeOutcome, error)
	StartLogin(ctx context.Context, requestID uuid.UUID, provider string) (redirectURL, state string, err error)
	CompleteLogin(ctx context.Context, in oauthapp.CallbackInput) (oauthapp.CompleteOutcome, error)
}

// AuthorizeHandlers serves /authorize, /login/{provider} and /callback/{provider}.
type AuthorizeHandlers struct {
	flow    AuthorizeFlow
	cookies Cookies
	pages   *Pages
}

// NewAuthorizeHandlers wires the handlers.
func NewAuthorizeHandlers(flow AuthorizeFlow, cookies Cookies, pages *Pages) *AuthorizeHandlers {
	return &AuthorizeHandlers{flow: flow, cookies: cookies, pages: pages}
}

// Register adds the routes to mux.
func (h *AuthorizeHandlers) Register(mux httpx.Router) {
	mux.Handle("GET /authorize", http.HandlerFunc(h.authorize))
	mux.Handle("GET /login/{provider}", http.HandlerFunc(h.login))
	mux.Handle("GET /callback/{provider}", http.HandlerFunc(h.callback))
	mux.Handle("GET /static/", Static())
}

var authorizeParams = []string{"client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "scope", "resource"}

func (h *AuthorizeHandlers) authorize(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	// OAuth 2.1 §3.1: parameters must not repeat. With two redirect_uri
	// values we can't know which one to trust, so nothing is redirected.
	for _, name := range authorizeParams {
		if len(q[name]) > 1 {
			h.pages.Error(w, r, http.StatusBadRequest, "Sign-in request is invalid", "The request repeats the "+name+" parameter.")
			return
		}
	}
	p := domain.AuthorizeParams{
		ClientID: q.Get("client_id"), RedirectURI: q.Get("redirect_uri"), ResponseType: q.Get("response_type"),
		CodeChallenge: q.Get("code_challenge"), CodeChallengeMethod: q.Get("code_challenge_method"),
		State: q.Get("state"), Scope: q.Get("scope"), Resource: q.Get("resource"),
	}
	out, err := h.flow.Authorize(r.Context(), p, h.cookies.Session(r))
	if err != nil {
		h.internalError(w, r, err)
		return
	}
	switch {
	case out.Error != nil:
		h.pages.Error(w, r, http.StatusBadRequest, "Sign-in request is invalid", out.Error.Description)
	case out.RedirectURL != "":
		redirect(w, out.RedirectURL)
	default:
		name := out.Client.Name
		if name == "" {
			name = out.Client.ID
		}
		choices := make([]SignInChoice, len(out.Providers))
		for i, p := range out.Providers {
			choices[i] = SignInChoice{
				ID: p.ID, Label: p.DisplayName,
				URL: "/login/" + url.PathEscape(p.ID) + "?request=" + url.QueryEscape(out.SignInRequestID.String()),
			}
		}
		h.pages.SignIn(w, r, name, choices)
	}
}

func (h *AuthorizeHandlers) login(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(r.URL.Query().Get("request"))
	if err != nil {
		h.expired(w, r)
		return
	}
	target, state, err := h.flow.StartLogin(r.Context(), id, r.PathValue("provider"))
	if err != nil {
		h.flowError(w, r, err)
		return
	}
	h.cookies.set(w, h.cookies.LoginName(state), state, domain.AuthRequestTTL)
	redirect(w, target)
}

func (h *AuthorizeHandlers) callback(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	out, err := h.flow.CompleteLogin(r.Context(), oauthapp.CallbackInput{
		Provider:      r.PathValue("provider"),
		State:         q.Get("state"),
		CookieState:   read(r, h.cookies.LoginName(q.Get("state"))),
		Code:          q.Get("code"),
		ProviderError: q.Get("error"),
	})
	if err != nil {
		h.flowError(w, r, err)
		return
	}
	h.cookies.clear(w, h.cookies.LoginName(q.Get("state")))
	if out.SessionToken != "" {
		h.cookies.SetSession(w, out.SessionToken)
	}
	redirect(w, out.RedirectURL)
}

func redirect(w http.ResponseWriter, target string) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Location", target)
	w.WriteHeader(http.StatusFound)
}

func (h *AuthorizeHandlers) expired(w http.ResponseWriter, r *http.Request) {
	h.pages.Error(w, r, http.StatusBadRequest, "This sign-in link has expired",
		fmt.Sprintf("It was already used or is more than %d minutes old. Go back to the site and sign in again.", int(domain.AuthRequestTTL.Minutes())))
}

func (h *AuthorizeHandlers) flowError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, oauthapp.ErrRequestNotFound):
		h.expired(w, r)
	case errors.Is(err, oauthapp.ErrLoginStateMismatch):
		h.pages.Error(w, r, http.StatusBadRequest, "Sign-in could not be confirmed",
			"This sign-in did not start in this browser, or its cookie was blocked. Go back to the site and sign in again.")
	case errors.Is(err, oauthapp.ErrUnknownProvider):
		h.pages.Error(w, r, http.StatusNotFound, "Unknown sign-in method", "This sign-in method is not available.")
	case errors.Is(err, oauthapp.ErrProviderFailed):
		httpx.LoggerFrom(r.Context()).Warn("identity provider sign-in failed", "error", err)
		h.pages.Error(w, r, http.StatusBadGateway, "Sign-in failed", "The sign-in provider did not confirm the sign-in. Please try again.")
	default:
		h.internalError(w, r, err)
	}
}

func (h *AuthorizeHandlers) internalError(w http.ResponseWriter, r *http.Request, err error) {
	httpx.LoggerFrom(r.Context()).Error("authorization flow failed", "error", err)
	h.pages.Error(w, r, http.StatusInternalServerError, "Something went wrong", "Please try again in a moment.")
}
