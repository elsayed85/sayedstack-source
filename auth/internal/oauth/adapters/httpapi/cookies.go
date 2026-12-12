// Package httpapi is the HTTP adapter for the oauth module: /authorize, the
// identity-provider round trip, /token, /revoke, /logout and discovery.
package httpapi

import (
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"time"

	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
)

// Cookies names and writes this service's cookies. With Secure (production)
// names carry the __Host- prefix, which makes browsers require Secure,
// Path=/ and no Domain attribute: the cookie is pinned to auth.sayedstack.com.
type Cookies struct {
	Secure bool
}

func (c Cookies) name(base string) string {
	if c.Secure {
		return "__Host-" + base
	}
	return base
}

// SessionName is the Auth session cookie's name.
func (c Cookies) SessionName() string { return c.name("auth_session") }

// LoginName is the binding cookie's name for one sign-in, derived from its
// state. Each sign-in gets its own cookie, so two tabs signing in at once do
// not overwrite each other. The value is still compared in full.
func (c Cookies) LoginName(state string) string {
	sum := sha256.Sum256([]byte(state))
	return c.name("auth_login_" + hex.EncodeToString(sum[:8]))
}

// Secure is false only for plain-HTTP local development (COOKIE_SECURE=false).
func (c Cookies) set(w http.ResponseWriter, name, value string, maxAge time.Duration) {
	http.SetCookie(w, &http.Cookie{ //nolint:gosec // Secure follows configuration; see above
		Name: name, Value: value, Path: "/", MaxAge: int(maxAge.Seconds()),
		HttpOnly: true, Secure: c.Secure, SameSite: http.SameSiteLaxMode,
	})
}

func (c Cookies) clear(w http.ResponseWriter, name string) {
	http.SetCookie(w, &http.Cookie{ //nolint:gosec // Secure follows configuration
		Name: name, Value: "", Path: "/", MaxAge: -1,
		HttpOnly: true, Secure: c.Secure, SameSite: http.SameSiteLaxMode,
	})
}

func read(r *http.Request, name string) string {
	ck, err := r.Cookie(name)
	if err != nil {
		return ""
	}
	return ck.Value
}

// Session reads the session token.
func (c Cookies) Session(r *http.Request) string { return read(r, c.SessionName()) }

// SetSession stores the session token.
func (c Cookies) SetSession(w http.ResponseWriter, token string) {
	c.set(w, c.SessionName(), token, domain.SessionTTL)
}

// ClearSession removes the session cookie.
func (c Cookies) ClearSession(w http.ResponseWriter) { c.clear(w, c.SessionName()) }

// RefreshName is a client's refresh-token cookie (design §6.3): one per
// client, so signing out of one app leaves the others alone.
func (c Cookies) RefreshName(client domain.Client) string { return c.name("rt_" + client.ID) }

// Refresh reads a client's refresh token cookie.
func (c Cookies) Refresh(r *http.Request, client domain.Client) string {
	return read(r, c.RefreshName(client))
}

// SetRefresh stores a client's refresh token until it expires.
func (c Cookies) SetRefresh(w http.ResponseWriter, client domain.Client, token string, expiresIn time.Duration) {
	c.set(w, c.RefreshName(client), token, expiresIn)
}

// ClearRefresh removes a client's refresh cookie.
func (c Cookies) ClearRefresh(w http.ResponseWriter, client domain.Client) {
	c.clear(w, c.RefreshName(client))
}

// ClearAll removes the session cookie and every client's refresh cookie:
// logout and account deletion both end everything in this browser.
func (c Cookies) ClearAll(w http.ResponseWriter, clients []domain.Client) {
	c.ClearSession(w)
	for _, client := range clients {
		c.ClearRefresh(w, client)
	}
}
