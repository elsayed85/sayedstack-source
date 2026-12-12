package clientsfile_test

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/oauth/adapters/clientsfile"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
)

func writeFile(t *testing.T, body string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "clients.json")
	require.NoError(t, os.WriteFile(path, []byte(body), 0o600))
	return path
}

const valid = `{"clients": [
 {"id": "web", "name": "SayedStack", "first_party": true,
  "redirect_uris": ["https://sayedstack.com/auth/callback"],
  "allowed_origins": ["https://sayedstack.com"],
  "scopes": ["account", "questions:write", "votes:write"]},
 {"id": "dev", "name": "Local", "first_party": true,
  "redirect_uris": ["http://localhost:4321/auth/callback", "http://127.0.0.1:4321/auth/callback"],
  "allowed_origins": ["http://localhost:4321"],
  "scopes": ["account"]}
]}`

func TestLoad_Valid(t *testing.T) {
	reg, err := clientsfile.Load(writeFile(t, valid))
	require.NoError(t, err)
	web, ok := reg.Get("web")
	require.True(t, ok)
	require.True(t, web.FirstParty)
	require.Equal(t, "account questions:write votes:write", web.Scopes.String())
	_, ok = reg.Get("nope")
	require.False(t, ok)
	require.ElementsMatch(t, []string{"https://sayedstack.com", "http://localhost:4321"}, reg.AllOrigins())
}

func TestLoad_Rejects(t *testing.T) {
	client := func(fields string) string {
		return `{"clients": [{"id": "web", "name": "W", "first_party": true, "allowed_origins": ["https://sayedstack.com"], ` + fields + `}]}`
	}
	cases := map[string]string{
		"internal scope":           client(`"redirect_uris": ["https://sayedstack.com/cb"], "scopes": ["users:delete"]`),
		"unknown scope":            client(`"redirect_uris": ["https://sayedstack.com/cb"], "scopes": ["openid"]`),
		"http to non-localhost":    client(`"redirect_uris": ["http://sayedstack.com/cb"], "scopes": ["account"]`),
		"fragment":                 client(`"redirect_uris": ["https://sayedstack.com/cb#x"], "scopes": ["account"]`),
		"relative":                 client(`"redirect_uris": ["/cb"], "scopes": ["account"]`),
		"no redirect":              client(`"redirect_uris": [], "scopes": ["account"]`),
		"duplicate id":             `{"clients": [{"id": "web", "name": "a", "redirect_uris": ["https://a.com/cb"], "scopes": ["account"], "first_party": true}, {"id": "web", "name": "b", "redirect_uris": ["https://b.com/cb"], "scopes": ["account"], "first_party": true}]}`,
		"bad id":                   `{"clients": [{"id": "Web Client", "name": "a", "redirect_uris": ["https://a.com/cb"], "scopes": ["account"], "first_party": true}]}`,
		"origin with path":         `{"clients": [{"id": "web", "name": "a", "redirect_uris": ["https://a.com/cb"], "allowed_origins": ["https://a.com/"], "scopes": ["account"], "first_party": true}]}`,
		"third party no resources": `{"clients": [{"id": "agent", "name": "a", "redirect_uris": ["https://a.com/cb"], "scopes": ["account"]}]}`,
		"unknown field":            `{"clients": [{"id": "web", "name": "a", "redirect_uris": ["https://a.com/cb"], "scopes": ["account"], "first_party": true, "secret": "x"}]}`,
		"empty":                    `{"clients": []}`,
		"not json":                 `nope`,
	}
	for name, body := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := clientsfile.Load(writeFile(t, body))
			require.Error(t, err)
		})
	}
}

func repoFile(t *testing.T, name string) string {
	_, file, _, _ := runtime.Caller(0)
	return filepath.Join(filepath.Dir(file), "..", "..", "..", "..", "config", name)
}

func TestProductionClientsFileIsValid(t *testing.T) {
	reg, err := clientsfile.Load(repoFile(t, "clients.production.json"))
	require.NoError(t, err)
	web, ok := reg.Get("web")
	require.True(t, ok)
	require.False(t, web.Scopes.Contains(domain.ScopeContentAdmin), "web never gets content:admin (design §6.2)")
	dash, ok := reg.Get("dashboard")
	require.True(t, ok)
	require.True(t, dash.Scopes.Contains(domain.ScopeContentAdmin))
	askClient, ok := reg.Get("ask")
	require.True(t, ok, "the Ask site signs members in (ADR 0010)")
	require.Equal(t, []string{"https://ask.sayedstack.com/auth/callback"}, askClient.RedirectURIs)
	require.Equal(t, "account questions:write votes:write", askClient.Scopes.String())
	for _, c := range []domain.Client{web, dash, askClient} {
		for _, uri := range c.RedirectURIs {
			require.Regexp(t, `^https://`, uri)
		}
	}
}

func TestDevelopmentClientsFileIsValid(t *testing.T) {
	reg, err := clientsfile.Load(repoFile(t, "clients.development.json"))
	require.NoError(t, err)
	_, ok := reg.Get("ask")
	require.True(t, ok)
}

func TestClientsFiles_AskAdminOnlyOnDashboard(t *testing.T) {
	for _, name := range []string{"clients.production.json", "clients.development.json"} {
		reg, err := clientsfile.Load(repoFile(t, name))
		require.NoError(t, err)
		dash, ok := reg.Get("dashboard")
		require.True(t, ok)
		require.True(t, dash.Scopes.Contains(domain.ScopeAskAdmin), name)
		for _, c := range reg.All() {
			if c.ID != "dashboard" {
				require.False(t, c.Scopes.Contains(domain.ScopeAskAdmin), "%s: %s", name, c.ID)
			}
		}
	}
}
