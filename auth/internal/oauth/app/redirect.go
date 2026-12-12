package app

import (
	"net/url"

	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
)

// BuildRedirect adds params to a registered redirect URI, keeping any query
// it was registered with.
func BuildRedirect(redirectURI string, params url.Values) string {
	u, err := url.Parse(redirectURI)
	if err != nil {
		// Registered URIs are validated at startup; this cannot happen.
		panic("invalid registered redirect URI: " + err.Error())
	}
	q := u.Query()
	for k, vs := range params {
		q[k] = vs
	}
	u.RawQuery = q.Encode()
	return u.String()
}

// successRedirect carries code, state and iss (RFC 9207).
func successRedirect(issuer, redirectURI, code, state string) string {
	v := url.Values{"code": {code}, "iss": {issuer}}
	if state != "" {
		v.Set("state", state)
	}
	return BuildRedirect(redirectURI, v)
}

func errorRedirect(issuer, redirectURI, state, code, description string) string {
	v := url.Values{"error": {code}, "error_description": {description}, "iss": {issuer}}
	if state != "" {
		v.Set("state", state)
	}
	return BuildRedirect(redirectURI, v)
}

func authorizeErrorRedirect(issuer string, p domain.AuthorizeParams, e *domain.AuthorizeError) string {
	return errorRedirect(issuer, p.RedirectURI, p.State, e.Code, e.Description)
}
