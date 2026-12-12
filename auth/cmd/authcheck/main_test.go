package main

import (
	"net/url"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestAuthorizeURL(t *testing.T) {
	u, err := url.Parse(authorizeURL("https://auth.sayedstack.com", "web", "https://sayedstack.com/auth/callback", "chal", "st"))
	require.NoError(t, err)
	q := u.Query()
	require.Equal(t, "/authorize", u.Path)
	require.Equal(t, "web", q.Get("client_id"))
	require.Equal(t, "S256", q.Get("code_challenge_method"))
	require.Equal(t, "chal", q.Get("code_challenge"))
	require.Equal(t, "https://api.sayedstack.com", q.Get("resource"))
	require.Equal(t, "code", q.Get("response_type"))
}

func TestParseCallback(t *testing.T) {
	code, err := parseCallback("https://sayedstack.com/auth/callback?code=c&state=st&iss=https%3A%2F%2Fauth.sayedstack.com", "https://auth.sayedstack.com", "st")
	require.NoError(t, err)
	require.Equal(t, "c", code)

	_, err = parseCallback("https://sayedstack.com/auth/callback?code=c&state=other&iss=https%3A%2F%2Fauth.sayedstack.com", "https://auth.sayedstack.com", "st")
	require.ErrorContains(t, err, "state")
	_, err = parseCallback("https://sayedstack.com/auth/callback?code=c&state=st&iss=https%3A%2F%2Fevil.example", "https://auth.sayedstack.com", "st")
	require.ErrorContains(t, err, "iss")
	_, err = parseCallback("https://sayedstack.com/auth/callback?error=access_denied&state=st&iss=https%3A%2F%2Fauth.sayedstack.com", "https://auth.sayedstack.com", "st")
	require.ErrorContains(t, err, "access_denied")
}
