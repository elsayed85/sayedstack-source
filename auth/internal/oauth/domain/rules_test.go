package domain_test

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
)

// RFC 7636 Appendix B.
const (
	rfcVerifier  = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	rfcChallenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
)

func TestVerifyPKCE_RFC7636Vector(t *testing.T) {
	require.True(t, domain.VerifyPKCE(rfcVerifier, rfcChallenge))
	require.False(t, domain.VerifyPKCE(rfcVerifier+"x", rfcChallenge))
}

func TestVerifyPKCE_RejectsMalformedVerifiers(t *testing.T) {
	long := make([]byte, 129)
	for i := range long {
		long[i] = 'a'
	}
	for _, v := range []string{"", "short", string(long), rfcVerifier[:42], rfcVerifier[:42] + "+"} {
		require.False(t, domain.VerifyPKCE(v, rfcChallenge), v)
	}
}

func TestValidChallenge(t *testing.T) {
	require.True(t, domain.ValidChallenge(rfcChallenge))
	require.False(t, domain.ValidChallenge(rfcChallenge[:42]))
	require.False(t, domain.ValidChallenge(rfcChallenge+"A"))
	require.False(t, domain.ValidChallenge("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw+cM"))
}

type lookup map[string]domain.Client

func (l lookup) Get(id string) (domain.Client, bool) { c, ok := l[id]; return c, ok }

var clients = lookup{"web": web, "dashboard": dashboard}

func params() domain.AuthorizeParams {
	return domain.AuthorizeParams{
		ClientID: "web", RedirectURI: "https://sayedstack.com/auth/callback", ResponseType: "code",
		CodeChallenge: rfcChallenge, CodeChallengeMethod: "S256", State: "xyz",
		Scope: "account votes:write", Resource: "https://api.sayedstack.com",
	}
}

func TestValidateAuthorize_Valid(t *testing.T) {
	req, aerr := domain.ValidateAuthorize(params(), clients, resources)
	require.Nil(t, aerr)
	require.Equal(t, "web", req.Client.ID)
	require.Equal(t, "account votes:write", req.Scope.String())
	require.Equal(t, "xyz", req.State)
	require.Equal(t, "https://api.sayedstack.com", req.Resource)
	require.Equal(t, rfcChallenge, req.CodeChallenge)
}

func TestValidateAuthorize_Errors(t *testing.T) {
	cases := map[string]struct {
		mutate       func(*domain.AuthorizeParams)
		code         string
		redirectable bool
	}{
		"unknown client":       {func(p *domain.AuthorizeParams) { p.ClientID = "nope" }, "invalid_request", false},
		"missing client":       {func(p *domain.AuthorizeParams) { p.ClientID = "" }, "invalid_request", false},
		"wrong redirect":       {func(p *domain.AuthorizeParams) { p.RedirectURI += "/" }, "invalid_request", false},
		"missing redirect":     {func(p *domain.AuthorizeParams) { p.RedirectURI = "" }, "invalid_request", false},
		"token response type":  {func(p *domain.AuthorizeParams) { p.ResponseType = "token" }, "unsupported_response_type", true},
		"missing challenge":    {func(p *domain.AuthorizeParams) { p.CodeChallenge = "" }, "invalid_request", true},
		"plain method":         {func(p *domain.AuthorizeParams) { p.CodeChallengeMethod = "plain" }, "invalid_request", true},
		"missing method":       {func(p *domain.AuthorizeParams) { p.CodeChallengeMethod = "" }, "invalid_request", true},
		"malformed challenge":  {func(p *domain.AuthorizeParams) { p.CodeChallenge = "abc" }, "invalid_request", true},
		"foreign resource":     {func(p *domain.AuthorizeParams) { p.Resource = "https://evil.example" }, "invalid_target", true},
		"scope outside client": {func(p *domain.AuthorizeParams) { p.Scope = "account content:admin" }, "invalid_scope", true},
		"unknown scope":        {func(p *domain.AuthorizeParams) { p.Scope = "openid" }, "invalid_scope", true},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			p := params()
			tc.mutate(&p)
			_, aerr := domain.ValidateAuthorize(p, clients, resources)
			require.NotNil(t, aerr)
			require.Equal(t, tc.code, aerr.Code)
			require.Equal(t, tc.redirectable, aerr.Redirectable)
			require.NotEmpty(t, aerr.Description)
		})
	}
}

func TestValidateAuthorize_EmptyScopeAndResourceAllowed(t *testing.T) {
	p := params()
	p.Scope, p.Resource, p.State = "", "", ""
	req, aerr := domain.ValidateAuthorize(p, clients, resources)
	require.Nil(t, aerr)
	require.True(t, req.Scope.IsEmpty())
}

var now = time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)

func family() domain.Family {
	return domain.Family{ID: uuid.New(), ClientID: "web", CreatedAt: now.Add(-time.Hour), ExpiresAt: now.Add(80 * 24 * time.Hour)}
}

func token() domain.RefreshToken {
	return domain.RefreshToken{ID: uuid.New(), IssuedAt: now.Add(-time.Minute), ExpiresAt: now.Add(29 * 24 * time.Hour)}
}

func rotatedAt(t domain.RefreshToken, at time.Time) domain.RefreshToken {
	t.RotatedAt = &at
	t.SuccessorID = uuid.New()
	return t
}

func TestDecideRefresh_RotateFresh(t *testing.T) {
	require.Equal(t, domain.DecisionRotate, domain.DecideRefresh(token(), family(), now))
}

func TestDecideRefresh_ReplayAt30sIsGrace(t *testing.T) {
	tok := rotatedAt(token(), now.Add(-30*time.Second))
	require.Equal(t, domain.DecisionReplayInGrace, domain.DecideRefresh(tok, family(), now))
}

func TestDecideRefresh_ReplayAfter30sIsReuse(t *testing.T) {
	tok := rotatedAt(token(), now.Add(-30*time.Second-time.Millisecond))
	require.Equal(t, domain.DecisionReuseDetected, domain.DecideRefresh(tok, family(), now))
}

func TestDecideRefresh_ExpiredTokenIsInvalidNotReuse(t *testing.T) {
	tok := token()
	tok.ExpiresAt = now
	require.Equal(t, domain.DecisionInvalid, domain.DecideRefresh(tok, family(), now))
}

func TestDecideRefresh_RotatedLongAgoAndExpiredIsReuse(t *testing.T) {
	// A spent token is evidence of theft even after it would have expired.
	tok := rotatedAt(token(), now.Add(-40*24*time.Hour))
	tok.ExpiresAt = now.Add(-10 * 24 * time.Hour)
	require.Equal(t, domain.DecisionReuseDetected, domain.DecideRefresh(tok, family(), now))
}

func TestDecideRefresh_RevokedFamilyIsInvalid(t *testing.T) {
	f := family()
	revoked := now.Add(-time.Minute)
	f.RevokedAt = &revoked
	require.Equal(t, domain.DecisionInvalid, domain.DecideRefresh(token(), f, now))
	require.Equal(t, domain.DecisionInvalid, domain.DecideRefresh(rotatedAt(token(), now.Add(-time.Second)), f, now))
}

func TestDecideRefresh_ExpiredFamilyIsInvalid(t *testing.T) {
	f := family()
	f.ExpiresAt = now
	require.Equal(t, domain.DecisionInvalid, domain.DecideRefresh(token(), f, now))
}

func TestNextExpiry_CappedByFamily(t *testing.T) {
	f := family()
	require.Equal(t, now.Add(domain.RefreshTokenTTL), domain.NextExpiry(f, now))
	f.ExpiresAt = now.Add(time.Hour)
	require.Equal(t, now.Add(time.Hour), domain.NextExpiry(f, now))
}

func TestLifetimes(t *testing.T) {
	require.Equal(t, 10*time.Minute, domain.AccessTokenTTL)
	require.Equal(t, 60*time.Second, domain.CodeTTL)
	require.Equal(t, 30*24*time.Hour, domain.RefreshTokenTTL)
	require.Equal(t, 30*time.Second, domain.RefreshGrace)
}

func TestExpiry_BoundaryIsExpired(t *testing.T) {
	s := domain.Session{ExpiresAt: now}
	require.False(t, s.ActiveAt(now))
	require.True(t, s.ActiveAt(now.Add(-time.Nanosecond)))
	c := domain.Code{ExpiresAt: now}
	require.True(t, c.ExpiredAt(now))
	p := domain.PendingAuthorization{ExpiresAt: now}
	require.True(t, p.ExpiredAt(now))
}
