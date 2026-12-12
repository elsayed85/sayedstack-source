// Package app is the composition root: the one place that knows every module
// and wires them together. Nothing else imports across module boundaries.
package app

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/rs/cors"

	accounthooks "github.com/elsayed85/sayedstack-auth/internal/account/adapters/hooks"
	accounthttp "github.com/elsayed85/sayedstack-auth/internal/account/adapters/httpapi"
	accountpg "github.com/elsayed85/sayedstack-auth/internal/account/adapters/postgres"
	accountapp "github.com/elsayed85/sayedstack-auth/internal/account/app"
	"github.com/elsayed85/sayedstack-auth/internal/identity/adapters/github"
	identitypg "github.com/elsayed85/sayedstack-auth/internal/identity/adapters/postgres"
	identityapp "github.com/elsayed85/sayedstack-auth/internal/identity/app"
	identitydomain "github.com/elsayed85/sayedstack-auth/internal/identity/domain"
	"github.com/elsayed85/sayedstack-auth/internal/keys"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/adapters/clientsfile"
	oauthhttp "github.com/elsayed85/sayedstack-auth/internal/oauth/adapters/httpapi"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/adapters/jwtsigner"
	oauthpg "github.com/elsayed85/sayedstack-auth/internal/oauth/adapters/postgres"
	oauthapp "github.com/elsayed85/sayedstack-auth/internal/oauth/app"
	oauthdomain "github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
	"github.com/elsayed85/sayedstack-auth/internal/platform/config"
	"github.com/elsayed85/sayedstack-auth/internal/platform/database"
	"github.com/elsayed85/sayedstack-auth/internal/platform/httpx"
)

type options struct {
	githubEndpoints github.Endpoints
	clock           clock.Clock
}

// Option adjusts wiring for tests.
type Option func(*options)

// WithGitHubEndpoints points the GitHub adapter at another server.
func WithGitHubEndpoints(e github.Endpoints) Option {
	return func(o *options) { o.githubEndpoints = e }
}

// WithClock replaces the system clock.
func WithClock(c clock.Clock) Option { return func(o *options) { o.clock = c } }

// App is the assembled service.
type App struct {
	pool    *pgxpool.Pool
	handler http.Handler
	worker  *accountapp.DeletionWorker
	grants  *oauthapp.Grants
	logger  *slog.Logger
}

// New assembles the service from validated configuration.
func New(ctx context.Context, cfg config.Config, logger *slog.Logger, opts ...Option) (*App, error) {
	o := options{githubEndpoints: github.DefaultEndpoints, clock: clock.System{}}
	for _, opt := range opts {
		opt(&o)
	}
	keySet, err := keys.LoadSet(cfg.SigningKeyFile, cfg.PreviousSigningKeyFile)
	if err != nil {
		return nil, err
	}
	clients, err := clientsfile.Load(cfg.ClientsFile)
	if err != nil {
		return nil, err
	}
	pool, err := database.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return nil, err
	}
	tx := database.NewTransactor(pool)
	clk := o.clock

	// Identity.
	providers := identityProvidersFromConfig(cfg, o)
	admins := make([]identitydomain.IdentityKey, len(cfg.Admins))
	for i, a := range cfg.Admins {
		admins[i] = identitydomain.IdentityKey{Provider: a.Provider, Subject: a.Subject}
	}
	identity := identityapp.NewService(identitypg.NewUserRepository(pool, tx), providers, identitydomain.NewRolePolicy(admins), clk)

	// OAuth.
	oauthStore := oauthpg.NewStore(pool)
	resources := oauthdomain.Resources{API: cfg.APIAudience, Auth: cfg.Issuer}
	directory := userDirectory{identity: identity}
	authorizer := oauthapp.NewAuthorizer(oauthapp.AuthorizerDeps{
		Issuer: cfg.Issuer, Resources: resources, Clients: clients,
		Providers: identityProviders(identity),
		Users:     directory, Store: oauthStore, Tx: tx, Clock: clk,
	})
	issuer := keys.NewIssuer(keySet)
	tokens := oauthapp.NewTokenService(oauthapp.TokenServiceDeps{
		Issuer: cfg.Issuer, Clients: clients, Users: directory, Store: oauthStore, Tx: tx, Clock: clk,
		Signer: jwtsigner.New(issuer, cfg.Issuer), RefreshKey: cfg.RefreshTokenKey,
	})

	grants := oauthapp.NewGrants(oauthapp.GrantsDeps{Store: oauthStore, Tx: tx, Clock: clk})

	// Account. Hook calls are bounded per call by the account module.
	hookClient := accounthooks.New(&http.Client{}, func(scope string) (string, error) {
		return issuer.SignService(cfg.Issuer, scope, cfg.InternalAudience, clk.Now())
	})
	accountDeps := accountapp.Deps{
		Users: accountUsers{identity: identity}, Grants: accountGrants{grants: grants},
		Jobs: accountpg.NewJobStore(pool), Hooks: hookClient, Tx: tx, Clock: clk,
		DeletionHooks: cfg.DeletionHooks, ExportHooks: cfg.ExportHooks, Logger: logger,
	}

	// HTTP.
	pages, err := oauthhttp.NewPages(cfg.SiteURL)
	if err != nil {
		pool.Close()
		return nil, fmt.Errorf("pages: %w", err)
	}
	cookies := oauthhttp.Cookies{Secure: cfg.CookieSecure}
	mux := http.NewServeMux()
	mux.Handle("GET /health", httpx.Health())
	mux.Handle("GET /ready", httpx.Ready(pool.Ping))
	oauthhttp.NewDiscoveryHandlers(cfg.Issuer, keySet).Register(mux)
	oauthhttp.NewAuthorizeHandlers(authorizer, cookies, pages).Register(mux)
	// Routes browser apps call cross-origin with cookies or bearer tokens.
	browser := httpx.CrossOriginRouter(mux, browserCORS(clients.AllOrigins()))
	oauthhttp.NewTokenHandlers(tokens, clients, cookies, clk).Register(browser)
	accounthttp.NewHandlers(accountapp.NewAccount(accountDeps), keys.NewVerifier(keySet, cfg.Issuer, clk), cfg.Issuer,
		func(w http.ResponseWriter) { cookies.ClearAll(w, clients.All()) }).Register(browser)

	return &App{
		pool:    pool,
		handler: httpx.Chain(mux, httpx.SecurityHeaders, httpx.RequestID, httpx.AccessLog(logger), httpx.Recover(logger)),
		worker:  accountapp.NewDeletionWorker(accountDeps),
		grants:  grants,
		logger:  logger,
	}, nil
}

// browserCORS lets registered client origins call the routes that browser
// apps use cross-origin, with cookies. Only routes registered through
// httpx.CrossOriginRouter get it.
func browserCORS(origins []string) httpx.Middleware {
	return cors.New(cors.Options{
		AllowedOrigins:   origins,
		AllowedMethods:   []string{http.MethodGet, http.MethodPost, http.MethodDelete},
		AllowedHeaders:   []string{"Authorization", "Content-Type"},
		AllowCredentials: true,
		MaxAge:           600,
	}).Handler
}

// Handler is the service's root HTTP handler.
func (a *App) Handler() http.Handler { return a.handler }

// Close releases the database pool.
func (a *App) Close() { a.pool.Close() }

// RunJobsOnce delivers due deletion jobs once.
func (a *App) RunJobsOnce(ctx context.Context) (int, error) { return a.worker.RunOnce(ctx) }

// identityProvidersFromConfig builds an adapter for every provider with
// credentials in config. Adding a provider is an adapter, a case here and its
// ID in config.KnownProviders; the sign-in page, routes, schema and /v1/me
// already handle any provider.
func identityProvidersFromConfig(cfg config.Config, o options) map[string]identityapp.Provider {
	out := map[string]identityapp.Provider{}
	for id, creds := range cfg.Providers {
		callback := cfg.Issuer + "/callback/" + id
		switch id {
		case github.ID:
			out[id] = identityapp.Provider{
				DisplayName: github.DisplayName,
				Client:      github.New(creds.ClientID, creds.ClientSecret, callback, o.githubEndpoints),
			}
		}
	}
	return out
}
