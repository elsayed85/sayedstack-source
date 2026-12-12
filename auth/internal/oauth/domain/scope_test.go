package domain_test

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
)

func TestParseScopes_SortsAndDedupes(t *testing.T) {
	s := domain.ParseScopes("votes:write  account votes:write")
	require.Equal(t, "account votes:write", s.String())
	require.True(t, s.Contains(domain.ScopeAccount))
	require.False(t, s.Contains(domain.ScopeContentAdmin))
	require.Empty(t, domain.ParseScopes("").String())
}

func TestScopeSet_IntersectAndSubset(t *testing.T) {
	a := domain.ParseScopes("account votes:write content:admin")
	b := domain.ParseScopes("account content:admin questions:write")
	require.Equal(t, "account content:admin", a.Intersect(b).String())
	require.True(t, domain.ParseScopes("account").SubsetOf(a))
	require.False(t, b.SubsetOf(a))
}

func TestRoleScopes(t *testing.T) {
	require.Equal(t, "account questions:write votes:write", domain.RoleScopes(domain.RoleMember).String())
	require.Equal(t, "account ask:admin content:admin questions:write votes:write", domain.RoleScopes(domain.RoleAdmin).String())
	require.Empty(t, domain.RoleScopes(domain.Role("unknown")).String())
}

func TestKnownScope(t *testing.T) {
	require.True(t, domain.IsClientScope(domain.ScopeContentAdmin))
	require.True(t, domain.IsClientScope(domain.ScopeAskAdmin))
	require.False(t, domain.IsClientScope(domain.ScopeUsersDelete), "internal scopes never go to clients")
	require.False(t, domain.IsClientScope("openid"))
}

var (
	web = domain.Client{
		ID: "web", FirstParty: true,
		RedirectURIs:   []string{"https://sayedstack.com/auth/callback"},
		AllowedOrigins: []string{"https://sayedstack.com"},
		Scopes:         domain.ParseScopes("account questions:write votes:write"),
	}
	dashboard = domain.Client{
		ID: "dashboard", FirstParty: true,
		RedirectURIs:   []string{"https://dashboard.sayedstack.com/auth/callback"},
		AllowedOrigins: []string{"https://dashboard.sayedstack.com"},
		Scopes:         domain.ParseScopes("account questions:write votes:write content:admin"),
	}
	ask = domain.Client{
		ID: "ask", FirstParty: true,
		RedirectURIs:   []string{"https://ask.sayedstack.com/auth/callback"},
		AllowedOrigins: []string{"https://ask.sayedstack.com"},
		Scopes:         domain.ParseScopes("account questions:write votes:write"),
	}
	resources = domain.Resources{API: "https://api.sayedstack.com", Auth: "https://auth.sayedstack.com"}
)

func TestGrantedScopes_WebAdminNeverGetsContentAdmin(t *testing.T) {
	got := domain.GrantedScopes(domain.ParseScopes("account content:admin"), web, domain.RoleAdmin)
	require.Equal(t, "account", got.String())
}

func TestGrantedScopes_DashboardAdminGetsContentAdmin(t *testing.T) {
	got := domain.GrantedScopes(domain.ParseScopes("account content:admin"), dashboard, domain.RoleAdmin)
	require.Equal(t, "account content:admin", got.String())
}

func TestGrantedScopes_DashboardAdminGetsAskAdmin(t *testing.T) {
	dash := dashboard
	dash.Scopes = domain.ParseScopes("account ask:admin content:admin")
	got := domain.GrantedScopes(domain.ParseScopes("account ask:admin"), dash, domain.RoleAdmin)
	require.Equal(t, "account ask:admin", got.String())
	require.Equal(t, "account", domain.GrantedScopes(domain.ParseScopes("ask:admin account"), dash, domain.RoleMember).String())
}

func TestGrantedScopes_AskClientNeverGetsAdminScopes(t *testing.T) {
	got := domain.GrantedScopes(domain.ScopeSet{}, ask, domain.RoleAdmin)
	require.Equal(t, "account questions:write votes:write", got.String())
	got = domain.GrantedScopes(domain.ParseScopes("ask:admin content:admin account"), ask, domain.RoleAdmin)
	require.Equal(t, "account", got.String())
}

func TestGrantedScopes_DashboardMemberDoesNot(t *testing.T) {
	got := domain.GrantedScopes(domain.ParseScopes("account content:admin"), dashboard, domain.RoleMember)
	require.Equal(t, "account", got.String())
}

func TestGrantedScopes_EmptyRequestMeansClientScopes(t *testing.T) {
	got := domain.GrantedScopes(domain.ScopeSet{}, web, domain.RoleMember)
	require.Equal(t, "account questions:write votes:write", got.String())
}

func TestAudienceFor_FirstPartyGetsAPIAndAuth(t *testing.T) {
	for _, resource := range []string{"", "https://api.sayedstack.com"} {
		aud, err := domain.AudienceFor(web, resource, resources)
		require.NoError(t, err)
		require.Equal(t, []string{"https://api.sayedstack.com", "https://auth.sayedstack.com"}, aud)
	}
	_, err := domain.AudienceFor(web, "https://mcp.sayedstack.com", resources)
	require.ErrorIs(t, err, domain.ErrInvalidTarget)
}

func TestAudienceFor_ThirdPartyNeedsResource(t *testing.T) {
	third := domain.Client{ID: "agent", Resources: []string{"https://mcp.sayedstack.com"}}
	_, err := domain.AudienceFor(third, "", resources)
	require.ErrorIs(t, err, domain.ErrInvalidTarget)
	aud, err := domain.AudienceFor(third, "https://mcp.sayedstack.com", resources)
	require.NoError(t, err)
	require.Equal(t, []string{"https://mcp.sayedstack.com"}, aud)
	_, err = domain.AudienceFor(third, "https://api.sayedstack.com", resources)
	require.ErrorIs(t, err, domain.ErrInvalidTarget)
}

func TestHasRedirectURI_ExactOnly(t *testing.T) {
	require.True(t, web.HasRedirectURI("https://sayedstack.com/auth/callback"))
	for _, uri := range []string{
		"https://sayedstack.com/auth/callback/",
		"https://SAYEDSTACK.com/auth/callback",
		"https://sayedstack.com/auth/callback?x=1",
		"https://sayedstack.com:443/auth/callback",
		"https://sayedstack.com/auth/Callback",
		"http://sayedstack.com/auth/callback",
		"",
	} {
		require.False(t, web.HasRedirectURI(uri), uri)
	}
}

func TestAllowsOrigin(t *testing.T) {
	require.True(t, web.AllowsOrigin("https://sayedstack.com"))
	require.False(t, web.AllowsOrigin("https://evil.sayedstack.com"))
	require.False(t, web.AllowsOrigin(""))
	require.False(t, web.AllowsOrigin("null"))
}
