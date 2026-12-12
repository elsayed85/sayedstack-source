package domain_test

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/identity/domain"
)

func gh(subject string) domain.Identity { return domain.Identity{Provider: "github", Subject: subject} }

func TestRolePolicy_AdminFromConfiguredIdentities(t *testing.T) {
	p := domain.NewRolePolicy([]domain.IdentityKey{{Provider: "github", Subject: "42"}})
	require.True(t, p.IsAdmin(domain.User{Identities: []domain.Identity{gh("42")}}))
	require.False(t, p.IsAdmin(domain.User{Identities: []domain.Identity{gh("43")}}))
	require.False(t, p.IsAdmin(domain.User{Identities: []domain.Identity{{Provider: "google", Subject: "42"}}}),
		"the same subject at another provider is a different person")
	require.False(t, p.IsAdmin(domain.User{}))
	require.False(t, domain.NewRolePolicy(nil).IsAdmin(domain.User{Identities: []domain.Identity{gh("42")}}))
}

func TestUser_PrimaryIsMostRecentlyUsedIdentity(t *testing.T) {
	u := domain.User{Identities: []domain.Identity{{Provider: "google", Login: "new"}, gh("1")}}
	require.Equal(t, "new", u.Primary().Login)
	require.Equal(t, domain.Identity{}, domain.User{}.Primary())
}
