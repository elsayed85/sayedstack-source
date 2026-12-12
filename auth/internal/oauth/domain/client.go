package domain

import (
	"errors"
	"slices"
)

// Client is a registered OAuth client. v1 clients are public browser apps
// (no secret) loaded from a versioned config file.
type Client struct {
	ID   string
	Name string
	// FirstParty clients are SayedStack's own apps: their tokens carry both the
	// API and the Auth audience (design §6.3). Third-party clients (MCP, agents)
	// get exactly one audience chosen by the resource parameter.
	FirstParty     bool
	RedirectURIs   []string
	AllowedOrigins []string
	Scopes         ScopeSet
	// Resources a third-party client may request (RFC 8707). Unused for first-party clients.
	Resources []string
}

// HasRedirectURI reports a byte-exact match with a registered redirect URI
// (OAuth 2.1 §2.3.1: no partial, prefix or normalised matching).
func (c Client) HasRedirectURI(uri string) bool {
	return uri != "" && slices.Contains(c.RedirectURIs, uri)
}

// AllowsOrigin reports whether a browser Origin header belongs to this client.
func (c Client) AllowsOrigin(origin string) bool {
	return origin != "" && origin != "null" && slices.Contains(c.AllowedOrigins, origin)
}

// Resources are the audiences this server issues tokens for.
type Resources struct {
	API  string // https://api.sayedstack.com
	Auth string // the issuer, for Auth's own /v1/me endpoints
}

// ErrInvalidTarget means the resource parameter is not allowed (RFC 8707 invalid_target).
var ErrInvalidTarget = errors.New("invalid_target")

// AudienceFor decides the token audience for client c and the requested resource.
func AudienceFor(c Client, resource string, r Resources) ([]string, error) {
	if c.FirstParty {
		if resource != "" && resource != r.API {
			return nil, ErrInvalidTarget
		}
		return []string{r.API, r.Auth}, nil
	}
	if resource == "" || !slices.Contains(c.Resources, resource) {
		return nil, ErrInvalidTarget
	}
	return []string{resource}, nil
}
