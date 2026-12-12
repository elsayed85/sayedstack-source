package app

import (
	"context"
	"errors"
	"fmt"
	"sort"

	"github.com/google/uuid"

	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
	"github.com/elsayed85/sayedstack-auth/internal/platform/secure"
)

// AuthorizerStore is the persistence the authorization flow needs.
type AuthorizerStore interface {
	RequestStore
	SessionStore
	CodeStore
}

// AuthorizerDeps wires an Authorizer.
type AuthorizerDeps struct {
	Issuer    string
	Resources domain.Resources
	Clients   domain.ClientLookup
	Providers map[string]IdentityProvider
	Users     UserDirectory
	Store     AuthorizerStore
	Tx        Transactor
	Clock     clock.Clock
}

// Authorizer runs /authorize and the identity-provider round trip.
type Authorizer struct{ d AuthorizerDeps }

// NewAuthorizer returns an Authorizer.
func NewAuthorizer(d AuthorizerDeps) *Authorizer { return &Authorizer{d: d} }

// AuthorizeOutcome says what the HTTP layer should do. Exactly one of
// RedirectURL, SignInRequestID or Error is set.
type AuthorizeOutcome struct {
	RedirectURL     string
	SignInRequestID uuid.UUID
	Client          domain.Client    // for the sign-in page
	Providers       []ProviderChoice // for the sign-in page, sorted by ID
	Error           *domain.AuthorizeError
}

// Authorize validates the request. With a live Auth session it issues a code
// at once (first-party clients have no consent screen); otherwise it stores
// the request and asks for sign-in.
func (a *Authorizer) Authorize(ctx context.Context, p domain.AuthorizeParams, sessionToken string) (AuthorizeOutcome, error) {
	req, aerr := domain.ValidateAuthorize(p, a.d.Clients, a.d.Resources)
	if aerr != nil {
		if aerr.Redirectable {
			return AuthorizeOutcome{RedirectURL: authorizeErrorRedirect(a.d.Issuer, p, aerr)}, nil
		}
		return AuthorizeOutcome{Error: aerr}, nil
	}
	now := a.d.Clock.Now()

	if sessionToken != "" {
		sess, err := a.d.Store.FindSession(ctx, secure.Hash(sessionToken))
		switch {
		case err == nil && sess.ActiveAt(now):
			redirect, err := a.issueCode(ctx, grantRequest{
				client: req.Client, redirectURI: req.RedirectURI, challenge: req.CodeChallenge,
				state: req.State, scope: req.Scope, resource: req.Resource,
			}, sess.UserID, uuid.NullUUID{UUID: sess.ID, Valid: true})
			if err == nil {
				return AuthorizeOutcome{RedirectURL: redirect}, nil
			}
			if !errors.Is(err, ErrUnknownUser) {
				return AuthorizeOutcome{}, err
			}
		case err != nil && !errors.Is(err, ErrNotFound):
			return AuthorizeOutcome{}, err
		}
	}

	pending := domain.PendingAuthorization{
		ID: uuid.Must(uuid.NewV7()), ClientID: req.Client.ID, RedirectURI: req.RedirectURI,
		CodeChallenge: req.CodeChallenge, State: req.State, Scope: req.Scope, Resource: req.Resource,
		CreatedAt: now, ExpiresAt: now.Add(domain.AuthRequestTTL),
	}
	if err := a.d.Store.CreateRequest(ctx, pending); err != nil {
		return AuthorizeOutcome{}, fmt.Errorf("store authorization request: %w", err)
	}
	return AuthorizeOutcome{SignInRequestID: pending.ID, Client: req.Client, Providers: a.providerChoices()}, nil
}

// ProviderChoice is one sign-in option on the sign-in page.
type ProviderChoice struct {
	ID          string // path segment in /login/{id}
	DisplayName string
}

func (a *Authorizer) providerChoices() []ProviderChoice {
	out := make([]ProviderChoice, 0, len(a.d.Providers))
	for id, p := range a.d.Providers {
		out = append(out, ProviderChoice{ID: id, DisplayName: p.DisplayName()})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

// StartLogin begins the provider round trip for a pending request. The
// returned state goes both to the provider and into a browser cookie; the
// callback must present both, which binds the sign-in to this browser.
func (a *Authorizer) StartLogin(ctx context.Context, requestID uuid.UUID, provider string) (redirectURL, state string, err error) {
	p, ok := a.d.Providers[provider]
	if !ok {
		return "", "", ErrUnknownProvider
	}
	pending, err := a.d.Store.GetRequest(ctx, requestID)
	if errors.Is(err, ErrNotFound) || (err == nil && pending.ExpiredAt(a.d.Clock.Now())) {
		return "", "", ErrRequestNotFound
	}
	if err != nil {
		return "", "", err
	}
	state, verifier := secure.RandomToken(), secure.RandomToken()
	if err := a.d.Store.AttachLogin(ctx, requestID, provider, secure.Hash(state), verifier); err != nil {
		if errors.Is(err, ErrNotFound) {
			return "", "", ErrRequestNotFound
		}
		return "", "", err
	}
	target, err := p.AuthCodeURL(state, verifier)
	if err != nil {
		return "", "", fmt.Errorf("%w: %w", ErrProviderFailed, err)
	}
	return target, state, nil
}

// CallbackInput is what the provider's redirect delivers.
type CallbackInput struct {
	Provider      string
	State         string // from the query
	CookieState   string // from the login cookie
	Code          string
	ProviderError string // e.g. access_denied when the user cancels
}

// CompleteOutcome is where to send the browser, plus a new session token
// (empty when sign-in did not happen).
type CompleteOutcome struct {
	RedirectURL  string
	SessionToken string
}

// CompleteLogin finishes the provider round trip: consumes the pending
// request, signs the user in, starts an Auth session and issues a code.
func (a *Authorizer) CompleteLogin(ctx context.Context, in CallbackInput) (CompleteOutcome, error) {
	if !secure.Equal(in.State, in.CookieState) {
		return CompleteOutcome{}, ErrLoginStateMismatch
	}
	provider, ok := a.d.Providers[in.Provider]
	if !ok {
		return CompleteOutcome{}, ErrUnknownProvider
	}
	pending, err := a.d.Store.ConsumeRequestByLoginState(ctx, secure.Hash(in.State))
	if errors.Is(err, ErrNotFound) {
		return CompleteOutcome{}, ErrRequestNotFound
	}
	if err != nil {
		return CompleteOutcome{}, err
	}
	client, ok := a.d.Clients.Get(pending.ClientID)
	if !ok || pending.ExpiredAt(a.d.Clock.Now()) || pending.Provider != in.Provider {
		return CompleteOutcome{}, ErrRequestNotFound
	}
	if in.ProviderError != "" {
		return CompleteOutcome{RedirectURL: errorRedirect(a.d.Issuer, pending.RedirectURI, pending.State,
			domain.ErrCodeAccessDenied, "The sign-in was cancelled or refused.")}, nil
	}

	userID, err := provider.SignIn(ctx, in.Code, pending.ProviderVerifier)
	if err != nil {
		return CompleteOutcome{}, fmt.Errorf("%w: %w", ErrProviderFailed, err)
	}

	var out CompleteOutcome
	err = a.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		now := a.d.Clock.Now()
		token := secure.RandomToken()
		sess := domain.Session{ID: uuid.Must(uuid.NewV7()), UserID: userID, CreatedAt: now, ExpiresAt: now.Add(domain.SessionTTL)}
		if err := a.d.Store.CreateSession(ctx, sess, secure.Hash(token)); err != nil {
			return fmt.Errorf("create session: %w", err)
		}
		redirect, err := a.issueCode(ctx, grantRequest{
			client: client, redirectURI: pending.RedirectURI, challenge: pending.CodeChallenge,
			state: pending.State, scope: pending.Scope, resource: pending.Resource,
		}, userID, uuid.NullUUID{UUID: sess.ID, Valid: true})
		if err != nil {
			return err
		}
		out = CompleteOutcome{RedirectURL: redirect, SessionToken: token}
		return nil
	})
	return out, err
}

type grantRequest struct {
	client      domain.Client
	redirectURI string
	challenge   string
	state       string
	scope       domain.ScopeSet
	resource    string
}

// issueCode decides scope and audience for the user and stores a new code.
func (a *Authorizer) issueCode(ctx context.Context, g grantRequest, userID uuid.UUID, sessionID uuid.NullUUID) (string, error) {
	profile, err := a.d.Users.Lookup(ctx, userID)
	if err != nil {
		return "", err
	}
	aud, err := domain.AudienceFor(g.client, g.resource, a.d.Resources)
	if err != nil {
		return "", err
	}
	now := a.d.Clock.Now()
	code := secure.RandomToken()
	c := domain.Code{
		ID: uuid.Must(uuid.NewV7()), ClientID: g.client.ID, RedirectURI: g.redirectURI, CodeChallenge: g.challenge,
		Scope: domain.GrantedScopes(g.scope, g.client, profile.Role), Audience: aud,
		UserID: userID, SessionID: sessionID, CreatedAt: now, ExpiresAt: now.Add(domain.CodeTTL),
	}
	if err := a.d.Store.CreateCode(ctx, c, secure.Hash(code)); err != nil {
		return "", fmt.Errorf("store code: %w", err)
	}
	return successRedirect(a.d.Issuer, g.redirectURI, code, g.state), nil
}
