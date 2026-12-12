package app

import (
	"context"
	"errors"

	"github.com/google/uuid"

	accountapp "github.com/elsayed85/sayedstack-auth/internal/account/app"
	identityapp "github.com/elsayed85/sayedstack-auth/internal/identity/app"
	identitydomain "github.com/elsayed85/sayedstack-auth/internal/identity/domain"
	oauthapp "github.com/elsayed85/sayedstack-auth/internal/oauth/app"
	oauthdomain "github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
)

// Bridges translate between modules so none of them imports another's use
// cases: each module declares the port it needs, and these adapt the others.

// providerBridge adapts one identity provider of the identity service to
// oauthapp.IdentityProvider.
type providerBridge struct {
	identity *identityapp.Service
	info     identityapp.ProviderInfo
}

func (p providerBridge) DisplayName() string { return p.info.DisplayName }

func (p providerBridge) AuthCodeURL(state, verifier string) (string, error) {
	return p.identity.AuthCodeURL(p.info.ID, state, verifier)
}

func (p providerBridge) SignIn(ctx context.Context, code, verifier string) (uuid.UUID, error) {
	u, err := p.identity.SignIn(ctx, p.info.ID, code, verifier)
	if err != nil {
		return uuid.Nil, err
	}
	return u.ID, nil
}

// identityProviders exposes every configured identity provider to oauth.
func identityProviders(identity *identityapp.Service) map[string]oauthapp.IdentityProvider {
	out := map[string]oauthapp.IdentityProvider{}
	for _, info := range identity.Providers() {
		out[info.ID] = providerBridge{identity: identity, info: info}
	}
	return out
}

func roleOf(identity *identityapp.Service, u identitydomain.User) oauthdomain.Role {
	if identity.IsAdmin(u) {
		return oauthdomain.RoleAdmin
	}
	return oauthdomain.RoleMember
}

// userDirectory adapts the identity service to oauthapp.UserDirectory.
type userDirectory struct{ identity *identityapp.Service }

func (d userDirectory) Lookup(ctx context.Context, id uuid.UUID) (oauthapp.UserProfile, error) {
	u, err := d.identity.Get(ctx, id)
	if errors.Is(err, identitydomain.ErrUserNotFound) {
		return oauthapp.UserProfile{}, oauthapp.ErrUnknownUser
	}
	if err != nil {
		return oauthapp.UserProfile{}, err
	}
	primary := u.Primary()
	return oauthapp.UserProfile{
		ID: u.ID, Role: roleOf(d.identity, u), Name: primary.Name, Login: primary.Login, Picture: primary.AvatarURL,
	}, nil
}

// accountUsers adapts the identity service to accountapp.Users.
type accountUsers struct{ identity *identityapp.Service }

func (a accountUsers) Get(ctx context.Context, id uuid.UUID) (accountapp.UserView, error) {
	u, err := a.identity.Get(ctx, id)
	if errors.Is(err, identitydomain.ErrUserNotFound) {
		return accountapp.UserView{}, accountapp.ErrUserGone
	}
	if err != nil {
		return accountapp.UserView{}, err
	}
	primary := u.Primary()
	view := accountapp.UserView{
		ID: u.ID, Role: string(roleOf(a.identity, u)), Login: primary.Login, Name: primary.Name, Picture: primary.AvatarURL,
		Identities: make([]accountapp.IdentityView, len(u.Identities)), CreatedAt: u.CreatedAt, UpdatedAt: u.UpdatedAt,
	}
	for i, id := range u.Identities {
		view.Identities[i] = accountapp.IdentityView{Provider: id.Provider, Subject: id.Subject, Login: id.Login, Name: id.Name, Picture: id.AvatarURL}
	}
	return view, nil
}

func (a accountUsers) Delete(ctx context.Context, id uuid.UUID) error {
	err := a.identity.Delete(ctx, id)
	if errors.Is(err, identitydomain.ErrUserNotFound) {
		return accountapp.ErrUserGone
	}
	return err
}

// accountGrants adapts the oauth Grants use cases to accountapp.Grants.
type accountGrants struct{ grants *oauthapp.Grants }

func (g accountGrants) ActiveSignIns(ctx context.Context, userID uuid.UUID) ([]accountapp.SignIn, error) {
	live, err := g.grants.ActiveSignIns(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]accountapp.SignIn, len(live))
	for i, s := range live {
		out[i] = accountapp.SignIn{ClientID: s.ClientID, Since: s.Since}
	}
	return out, nil
}

func (g accountGrants) RevokeAll(ctx context.Context, userID uuid.UUID) error {
	return g.grants.RevokeAllForUser(ctx, userID)
}
