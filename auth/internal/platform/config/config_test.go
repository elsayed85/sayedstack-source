package config_test

import (
	"encoding/base64"
	"log/slog"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/platform/config"
)

func validEnv() map[string]string {
	return map[string]string{
		"AUTH_ISSUER":          "https://auth.sayedstack.com",
		"DATABASE_URL":         "postgres://u:p@localhost:5432/app_auth",
		"SIGNING_KEY_FILE":     "/run/secrets/signing-key.pem",
		"REFRESH_TOKEN_KEY":    base64.StdEncoding.EncodeToString([]byte(strings.Repeat("k", 32))),
		"GITHUB_CLIENT_ID":     "gh-id",
		"GITHUB_CLIENT_SECRET": "gh-secret",
		"ADMIN_IDENTITIES":     "github:42",
	}
}

func load(env map[string]string) (config.Config, error) {
	return config.Load(func(k string) string { return env[k] })
}

func TestLoad_Defaults(t *testing.T) {
	cfg, err := load(validEnv())
	require.NoError(t, err)
	require.Equal(t, "https://auth.sayedstack.com", cfg.Issuer)
	require.Equal(t, "https://api.sayedstack.com", cfg.APIAudience)
	require.Equal(t, "https://api.sayedstack.com/internal", cfg.InternalAudience)
	require.Equal(t, ":8080", cfg.HTTPAddr)
	require.True(t, cfg.CookieSecure)
	require.Equal(t, slog.LevelInfo, cfg.LogLevel)
	require.Equal(t, "/app/config/clients.production.json", cfg.ClientsFile)
	require.Len(t, cfg.RefreshTokenKey, 32)
	require.Equal(t, "https://sayedstack.com", cfg.SiteURL)
	require.Equal(t, map[string]config.ProviderCredentials{"github": {ClientID: "gh-id", ClientSecret: "gh-secret"}}, cfg.Providers)
}

func TestLoad_RequiresSecrets(t *testing.T) {
	for _, name := range []string{"DATABASE_URL", "REFRESH_TOKEN_KEY", "SIGNING_KEY_FILE"} {
		t.Run(name, func(t *testing.T) {
			env := validEnv()
			delete(env, name)
			_, err := load(env)
			require.ErrorContains(t, err, name)
		})
	}
}

func TestLoad_RefreshKeyAtLeast32Bytes(t *testing.T) {
	env := validEnv()
	env["REFRESH_TOKEN_KEY"] = base64.StdEncoding.EncodeToString([]byte("short"))
	_, err := load(env)
	require.ErrorContains(t, err, "REFRESH_TOKEN_KEY")
}

func TestLoad_ParsesHooksAndAdmins(t *testing.T) {
	env := validEnv()
	env["ADMIN_IDENTITIES"] = "github:1, github:2"
	env["DELETION_HOOKS"] = "content=http://content:8000/internal/v1/user-deletions"
	env["EXPORT_HOOKS"] = "content=http://content:8000/internal/v1/users/{sub}/export"
	cfg, err := load(env)
	require.NoError(t, err)
	require.Equal(t, []config.Identity{{Provider: "github", Subject: "1"}, {Provider: "github", Subject: "2"}}, cfg.Admins)
	require.Equal(t, map[string]string{"content": "http://content:8000/internal/v1/user-deletions"}, cfg.DeletionHooks)
	require.Equal(t, map[string]string{"content": "http://content:8000/internal/v1/users/{sub}/export"}, cfg.ExportHooks)
}

func TestLoad_RejectsBadHook(t *testing.T) {
	env := validEnv()
	env["DELETION_HOOKS"] = "content"
	_, err := load(env)
	require.ErrorContains(t, err, "DELETION_HOOKS")
}

func TestLoad_RejectsBadAdminIdentity(t *testing.T) {
	for _, v := range []string{"42", "github:", ":42", "gitlab:42"} {
		env := validEnv()
		env["ADMIN_IDENTITIES"] = v
		_, err := load(env)
		require.ErrorContains(t, err, "ADMIN_IDENTITIES", v)
	}
}

// A provider is enabled by setting both of its credentials; at least one
// provider must be enabled, and half a pair is a mistake.
func TestLoad_ProviderCredentials(t *testing.T) {
	env := validEnv()
	delete(env, "GITHUB_CLIENT_SECRET")
	_, err := load(env)
	require.ErrorContains(t, err, "GITHUB_CLIENT_SECRET")

	env = validEnv()
	delete(env, "GITHUB_CLIENT_ID")
	delete(env, "GITHUB_CLIENT_SECRET")
	delete(env, "ADMIN_IDENTITIES")
	_, err = load(env)
	require.ErrorContains(t, err, "no identity provider")
}

func TestLoad_SiteURLMustBeAbsolute(t *testing.T) {
	env := validEnv()
	env["SITE_URL"] = "sayedstack.com"
	_, err := load(env)
	require.ErrorContains(t, err, "SITE_URL")
}

func TestLoad_IssuerMustBeHTTPSUnlessInsecureCookies(t *testing.T) {
	env := validEnv()
	env["AUTH_ISSUER"] = "http://localhost:8080"
	_, err := load(env)
	require.ErrorContains(t, err, "AUTH_ISSUER")

	env["COOKIE_SECURE"] = "false"
	cfg, err := load(env)
	require.NoError(t, err)
	require.False(t, cfg.CookieSecure)
}

func TestLoad_IssuerHasNoTrailingSlashOrPath(t *testing.T) {
	env := validEnv()
	env["AUTH_ISSUER"] = "https://auth.sayedstack.com/"
	_, err := load(env)
	require.ErrorContains(t, err, "AUTH_ISSUER")
}
