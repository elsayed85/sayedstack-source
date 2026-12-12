// Package config loads the service configuration from environment variables
// and validates it once at startup, so a misconfigured container fails fast
// instead of misbehaving at the first request.
package config

import (
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strconv"
	"strings"
)

// Config is the complete, validated runtime configuration.
type Config struct {
	Issuer           string // AUTH_ISSUER, e.g. https://auth.sayedstack.com
	APIAudience      string // AUTH_API_AUDIENCE
	InternalAudience string // AUTH_INTERNAL_AUDIENCE
	HTTPAddr         string // HTTP_ADDR

	DatabaseURL string // DATABASE_URL

	SigningKeyFile         string // SIGNING_KEY_FILE (active ES256 key, PEM)
	PreviousSigningKeyFile string // PREVIOUS_SIGNING_KEY_FILE (optional, verification only)
	RefreshTokenKey        []byte // REFRESH_TOKEN_KEY (base64, >= 32 bytes)

	// Providers holds the credentials of each enabled identity provider,
	// keyed by provider ID. A provider is enabled by setting both of its
	// <PROVIDER>_CLIENT_ID and <PROVIDER>_CLIENT_SECRET.
	Providers map[string]ProviderCredentials
	Admins    []Identity // ADMIN_IDENTITIES (provider:subject,...)
	SiteURL   string     // SITE_URL: where "back to the site" links point

	ClientsFile   string            // CLIENTS_FILE
	DeletionHooks map[string]string // DELETION_HOOKS (name=url,...)
	ExportHooks   map[string]string // EXPORT_HOOKS (name=url,...; url may contain {sub})

	CookieSecure bool       // COOKIE_SECURE (default true)
	LogLevel     slog.Level // LOG_LEVEL (debug|info|warn|error)
}

// ProviderCredentials are an identity provider's OAuth app credentials.
type ProviderCredentials struct {
	ClientID     string
	ClientSecret string
}

// Identity is an account at a provider: the provider ID and its stable
// user ID (for GitHub, the numeric user ID).
type Identity struct {
	Provider string
	Subject  string
}

// KnownProviders lists the identity providers this build has adapters for.
// Adding one means an adapter, an entry here and one in internal/app.
var KnownProviders = []string{"github"}

// DefaultHTTPAddr is the listen address when HTTP_ADDR is unset.
const DefaultHTTPAddr = ":8080"

const minRefreshKeyBytes = 32

// Load reads and validates the configuration. getenv is os.Getenv in
// production and a map lookup in tests.
func Load(getenv func(string) string) (Config, error) {
	r := reader{getenv: getenv}
	cfg := Config{
		Issuer:                 r.str("AUTH_ISSUER", "https://auth.sayedstack.com"),
		APIAudience:            r.str("AUTH_API_AUDIENCE", "https://api.sayedstack.com"),
		InternalAudience:       r.str("AUTH_INTERNAL_AUDIENCE", "https://api.sayedstack.com/internal"),
		HTTPAddr:               r.str("HTTP_ADDR", DefaultHTTPAddr),
		DatabaseURL:            r.required("DATABASE_URL"),
		SigningKeyFile:         r.required("SIGNING_KEY_FILE"),
		PreviousSigningKeyFile: r.str("PREVIOUS_SIGNING_KEY_FILE", ""),
		RefreshTokenKey:        r.secretKey("REFRESH_TOKEN_KEY"),
		Providers:              r.providers(),
		SiteURL:                r.str("SITE_URL", "https://sayedstack.com"),
		ClientsFile:            r.str("CLIENTS_FILE", "/app/config/clients.production.json"),
		DeletionHooks:          r.hooks("DELETION_HOOKS"),
		ExportHooks:            r.hooks("EXPORT_HOOKS"),
		CookieSecure:           r.boolean("COOKIE_SECURE", true),
		LogLevel:               r.level("LOG_LEVEL"),
	}
	cfg.Admins = r.identities("ADMIN_IDENTITIES", cfg.Providers)
	r.origin("AUTH_ISSUER", cfg.Issuer, cfg.CookieSecure)
	r.absoluteURL("SITE_URL", cfg.SiteURL)
	r.absoluteURL("AUTH_API_AUDIENCE", cfg.APIAudience)
	r.absoluteURL("AUTH_INTERNAL_AUDIENCE", cfg.InternalAudience)
	if err := errors.Join(r.errs...); err != nil {
		return Config{}, fmt.Errorf("invalid configuration: %w", err)
	}
	return cfg, nil
}

// reader collects every problem instead of stopping at the first, so one
// failed start shows the operator everything that needs fixing.
type reader struct {
	getenv func(string) string
	errs   []error
}

func (r *reader) fail(name, format string, args ...any) {
	r.errs = append(r.errs, fmt.Errorf("%s: %s", name, fmt.Sprintf(format, args...)))
}

func (r *reader) str(name, def string) string {
	if v := strings.TrimSpace(r.getenv(name)); v != "" {
		return v
	}
	return def
}

func (r *reader) required(name string) string {
	v := strings.TrimSpace(r.getenv(name))
	if v == "" {
		r.fail(name, "is required")
	}
	return v
}

func (r *reader) secretKey(name string) []byte {
	v := r.required(name)
	if v == "" {
		return nil
	}
	key, err := base64.StdEncoding.DecodeString(v)
	if err != nil {
		r.fail(name, "must be standard base64")
		return nil
	}
	if len(key) < minRefreshKeyBytes {
		r.fail(name, "must decode to at least %d bytes", minRefreshKeyBytes)
		return nil
	}
	return key
}

func (r *reader) providers() map[string]ProviderCredentials {
	out := map[string]ProviderCredentials{}
	for _, id := range KnownProviders {
		prefix := strings.ToUpper(id)
		idName, secretName := prefix+"_CLIENT_ID", prefix+"_CLIENT_SECRET"
		c := ProviderCredentials{ClientID: r.str(idName, ""), ClientSecret: r.str(secretName, "")}
		switch {
		case c.ClientID == "" && c.ClientSecret == "":
			continue
		case c.ClientID == "":
			r.fail(idName, "is required when %s is set", secretName)
		case c.ClientSecret == "":
			r.fail(secretName, "is required when %s is set", idName)
		default:
			out[id] = c
		}
	}
	if len(out) == 0 && len(r.errs) == 0 {
		r.fail("identity providers", "no identity provider is configured; set one's client ID and secret, e.g. GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET")
	}
	return out
}

// identities parses provider:subject entries; each provider must be enabled.
func (r *reader) identities(name string, enabled map[string]ProviderCredentials) []Identity {
	v := strings.TrimSpace(r.getenv(name))
	if v == "" {
		return nil
	}
	var out []Identity
	for _, part := range strings.Split(v, ",") {
		provider, subject, ok := strings.Cut(strings.TrimSpace(part), ":")
		if !ok || provider == "" || subject == "" {
			r.fail(name, "%q must look like provider:subject, e.g. github:12345", strings.TrimSpace(part))
			continue
		}
		if _, on := enabled[provider]; !on {
			r.fail(name, "%q names provider %q, which is not configured", strings.TrimSpace(part), provider)
			continue
		}
		out = append(out, Identity{Provider: provider, Subject: subject})
	}
	return out
}

func (r *reader) hooks(name string) map[string]string {
	out := map[string]string{}
	v := strings.TrimSpace(r.getenv(name))
	if v == "" {
		return out
	}
	for _, part := range strings.Split(v, ",") {
		hookName, rawURL, ok := strings.Cut(strings.TrimSpace(part), "=")
		if !ok || hookName == "" {
			r.fail(name, "entries must look like name=url")
			continue
		}
		if _, dup := out[hookName]; dup {
			r.fail(name, "duplicate hook %q", hookName)
			continue
		}
		u, err := url.Parse(rawURL)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
			r.fail(name, "hook %q needs an absolute http(s) URL", hookName)
			continue
		}
		out[hookName] = rawURL
	}
	return out
}

func (r *reader) boolean(name string, def bool) bool {
	v := strings.TrimSpace(r.getenv(name))
	if v == "" {
		return def
	}
	b, err := strconv.ParseBool(v)
	if err != nil {
		r.fail(name, "must be true or false")
		return def
	}
	return b
}

func (r *reader) level(name string) slog.Level {
	var lvl slog.Level
	v := strings.TrimSpace(r.getenv(name))
	if v == "" {
		return slog.LevelInfo
	}
	if err := lvl.UnmarshalText([]byte(v)); err != nil {
		r.fail(name, "must be debug, info, warn or error")
	}
	return lvl
}

// origin checks that the issuer is a bare origin. RFC 8414 compares issuers
// byte for byte, so a trailing slash or path would break every client.
func (r *reader) origin(name, v string, secure bool) {
	u, err := url.Parse(v)
	if err != nil || u.Host == "" || u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
		r.fail(name, "must be a bare origin such as https://auth.sayedstack.com")
		return
	}
	if u.Scheme != "https" && (secure || u.Scheme != "http") {
		r.fail(name, "must use https (http is allowed only with COOKIE_SECURE=false)")
	}
}

func (r *reader) absoluteURL(name, v string) {
	u, err := url.Parse(v)
	if err != nil || u.Scheme == "" || u.Host == "" {
		r.fail(name, "must be an absolute URL")
	}
}
