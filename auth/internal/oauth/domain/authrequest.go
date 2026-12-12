package domain

import "errors"

// AuthorizeParams are the raw /authorize query parameters.
type AuthorizeParams struct {
	ClientID            string
	RedirectURI         string
	ResponseType        string
	CodeChallenge       string
	CodeChallengeMethod string
	State               string
	Scope               string
	Resource            string
}

// AuthorizationRequest is a validated /authorize request.
type AuthorizationRequest struct {
	Client        Client
	RedirectURI   string
	CodeChallenge string
	State         string
	Scope         ScopeSet // requested; may be empty (= client's scopes)
	Resource      string
}

// AuthorizeError is a rejected /authorize request. When Redirectable is
// false the client or redirect URI could not be trusted, so the error is
// shown to the user instead of being sent anywhere (OAuth 2.1 §4.1.2.1).
type AuthorizeError struct {
	Code         string
	Description  string
	Redirectable bool
}

// ClientLookup finds registered clients.
type ClientLookup interface {
	Get(id string) (Client, bool)
}

// ValidateAuthorize checks an authorization request. The order matters:
// nothing is redirected until both client and redirect URI are trusted.
func ValidateAuthorize(p AuthorizeParams, clients ClientLookup, r Resources) (AuthorizationRequest, *AuthorizeError) {
	client, ok := clients.Get(p.ClientID)
	if !ok {
		return AuthorizationRequest{}, &AuthorizeError{ErrCodeInvalidRequest, "Unknown client.", false}
	}
	if !client.HasRedirectURI(p.RedirectURI) {
		return AuthorizationRequest{}, &AuthorizeError{ErrCodeInvalidRequest, "The redirect URI is not registered for this client.", false}
	}
	redirect := func(code, desc string) (AuthorizationRequest, *AuthorizeError) {
		return AuthorizationRequest{}, &AuthorizeError{code, desc, true}
	}
	if p.ResponseType != "code" {
		return redirect(ErrCodeUnsupportedResponseType, "Only response_type=code is supported.")
	}
	if p.CodeChallengeMethod != "S256" || !ValidChallenge(p.CodeChallenge) {
		return redirect(ErrCodeInvalidRequest, "PKCE is required: send code_challenge with code_challenge_method=S256.")
	}
	if _, err := AudienceFor(client, p.Resource, r); errors.Is(err, ErrInvalidTarget) {
		return redirect(ErrCodeInvalidTarget, "The requested resource is not available to this client.")
	}
	scope := ParseScopes(p.Scope)
	if !scope.SubsetOf(client.Scopes) {
		return redirect(ErrCodeInvalidScope, "The requested scope is not allowed for this client.")
	}
	return AuthorizationRequest{
		Client: client, RedirectURI: p.RedirectURI, CodeChallenge: p.CodeChallenge,
		State: p.State, Scope: scope, Resource: p.Resource,
	}, nil
}
