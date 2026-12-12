// Package jwtsigner adapts the keys package to the oauth AccessTokenSigner port.
package jwtsigner

import (
	"github.com/elsayed85/sayedstack-auth/internal/keys"
	oauthapp "github.com/elsayed85/sayedstack-auth/internal/oauth/app"
)

// Signer implements oauthapp.AccessTokenSigner.
type Signer struct {
	issuer *keys.Issuer
	iss    string
}

// New returns a Signer that stamps iss on every token.
func New(issuer *keys.Issuer, iss string) *Signer { return &Signer{issuer: issuer, iss: iss} }

// Sign implements oauthapp.AccessTokenSigner.
func (s *Signer) Sign(t oauthapp.AccessToken) (string, error) {
	return s.issuer.Sign(keys.Claims{
		Issuer: s.iss, Subject: t.Subject.String(), Audience: t.Audience,
		ClientID: t.ClientID, Scope: t.Scope.String(), Role: string(t.Role),
		Name: t.Name, Login: t.Login, Picture: t.Picture,
		IssuedAt: t.IssuedAt, Expiry: t.ExpiresAt, ID: t.ID.String(),
	})
}
