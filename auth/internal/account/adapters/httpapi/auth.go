// Package httpapi is the HTTP adapter for the account module: /v1/me,
// /v1/me/export and DELETE /v1/me, protected by Auth's own access tokens.
package httpapi

import (
	"context"
	"net/http"
	"strings"

	"github.com/google/uuid"

	"github.com/elsayed85/sayedstack-auth/internal/keys"
	"github.com/elsayed85/sayedstack-auth/internal/platform/httpx"
)

// TokenVerifier checks access tokens.
type TokenVerifier interface {
	Verify(raw, audience string) (keys.Claims, error)
}

// Principal is the authenticated caller.
type Principal struct {
	Subject uuid.UUID
}

type principalKey struct{}

// PrincipalFrom returns the caller set by RequireBearer.
func PrincipalFrom(ctx context.Context) Principal {
	p, _ := ctx.Value(principalKey{}).(Principal)
	return p
}

// RequireBearer accepts only tokens for audience that carry scope, and whose
// subject is a user ID (service tokens are refused). Errors follow RFC 6750 §3.
func RequireBearer(v TokenVerifier, audience, scope string) httpx.Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			scheme, raw, ok := strings.Cut(r.Header.Get("Authorization"), " ")
			if !ok || !strings.EqualFold(scheme, "Bearer") || raw == "" {
				invalidToken(w, r, "A bearer token is required.")
				return
			}
			claims, err := v.Verify(raw, audience)
			if err != nil {
				invalidToken(w, r, "The access token is invalid or expired.")
				return
			}
			sub, err := uuid.Parse(claims.Subject)
			if err != nil {
				invalidToken(w, r, "The access token is not a user token.")
				return
			}
			if !claims.HasScope(scope) {
				w.Header().Set("WWW-Authenticate", `Bearer error="insufficient_scope", scope="`+scope+`"`)
				httpx.WriteProblem(w, r, http.StatusForbidden, "insufficient-scope", "Insufficient scope", "This endpoint needs the "+scope+" scope.")
				return
			}
			httpx.SetSubject(r.Context(), sub.String())
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), principalKey{}, Principal{Subject: sub})))
		})
	}
}

func invalidToken(w http.ResponseWriter, r *http.Request, detail string) {
	w.Header().Set("WWW-Authenticate", `Bearer error="invalid_token"`)
	httpx.WriteProblem(w, r, http.StatusUnauthorized, "invalid-token", "Invalid token", detail)
}
