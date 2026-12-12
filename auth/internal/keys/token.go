package keys

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/go-jose/go-jose/v4"
	"github.com/go-jose/go-jose/v4/jwt"
	"github.com/google/uuid"

	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
)

// TokenType is the JWT "typ" header for access tokens (RFC 9068 §2.1).
// Checking it stops other JWTs signed with the same key being used as access tokens.
const TokenType = "at+jwt"

const leeway = 5 * time.Second

// Claims are the access token claims (system design §6.3).
type Claims struct {
	Issuer   string
	Subject  string
	Audience []string
	ClientID string
	Scope    string
	Role     string
	Name     string
	Login    string
	Picture  string
	IssuedAt time.Time
	Expiry   time.Time
	ID       string
}

// HasScope reports whether the space-separated scope claim contains s.
// Resource servers check scopes with this, so they need no oauth types.
func (c Claims) HasScope(s string) bool {
	if s == "" {
		return false
	}
	for _, have := range strings.Fields(c.Scope) {
		if have == s {
			return true
		}
	}
	return false
}

type wireClaims struct {
	Issuer   string           `json:"iss"`
	Subject  string           `json:"sub"`
	Audience audienceArray    `json:"aud"`
	ClientID string           `json:"client_id"`
	Scope    string           `json:"scope"`
	Role     string           `json:"role,omitempty"`
	Name     string           `json:"name,omitempty"`
	Login    string           `json:"login,omitempty"`
	Picture  string           `json:"picture,omitempty"`
	IssuedAt *jwt.NumericDate `json:"iat"`
	Expiry   *jwt.NumericDate `json:"exp"`
	ID       string           `json:"jti"`
}

// audienceArray always serialises as a JSON array (go-jose's jwt.Audience
// collapses one value to a string), so every client parses one shape.
type audienceArray []string

func (a audienceArray) MarshalJSON() ([]byte, error) { return json.Marshal([]string(a)) }

func (a *audienceArray) UnmarshalJSON(b []byte) error {
	var aud jwt.Audience
	if err := aud.UnmarshalJSON(b); err != nil {
		return err
	}
	*a = audienceArray(aud)
	return nil
}

// Issuer signs access tokens with the active key.
type Issuer struct {
	set *Set
}

// NewIssuer returns an Issuer for set.
func NewIssuer(set *Set) *Issuer { return &Issuer{set: set} }

// Sign returns a compact JWS with kid and typ=at+jwt headers.
func (i *Issuer) Sign(c Claims) (string, error) {
	key := i.set.Active()
	opts := (&jose.SignerOptions{}).WithType(TokenType).WithHeader(jose.HeaderKey("kid"), key.KID())
	signer, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.ES256, Key: key.Private()}, opts)
	if err != nil {
		return "", fmt.Errorf("new signer: %w", err)
	}
	w := wireClaims{
		Issuer: c.Issuer, Subject: c.Subject, Audience: audienceArray(c.Audience),
		ClientID: c.ClientID, Scope: c.Scope, Role: c.Role, Name: c.Name, Login: c.Login, Picture: c.Picture,
		IssuedAt: jwt.NewNumericDate(c.IssuedAt), Expiry: jwt.NewNumericDate(c.Expiry), ID: c.ID,
	}
	return jwt.Signed(signer).Claims(w).Serialize()
}

// Verifier checks tokens signed by any key in the set.
type Verifier struct {
	set    *Set
	issuer string
	clock  clock.Clock
}

// NewVerifier returns a Verifier that requires iss == issuer.
func NewVerifier(set *Set, issuer string, clk clock.Clock) *Verifier {
	return &Verifier{set: set, issuer: issuer, clock: clk}
}

// ErrInvalidToken wraps every verification failure.
var ErrInvalidToken = errors.New("invalid token")

// Verify checks algorithm (ES256 only), typ, kid, signature, issuer,
// audience (must contain audience) and time claims with a 5 s leeway.
func (v *Verifier) Verify(raw, audience string) (Claims, error) {
	tok, err := jwt.ParseSigned(raw, []jose.SignatureAlgorithm{jose.ES256})
	if err != nil {
		return Claims{}, fmt.Errorf("%w: %w", ErrInvalidToken, err)
	}
	if len(tok.Headers) != 1 {
		return Claims{}, fmt.Errorf("%w: expected one signature", ErrInvalidToken)
	}
	h := tok.Headers[0]
	if typ, _ := h.ExtraHeaders[jose.HeaderType].(string); typ != TokenType {
		return Claims{}, fmt.Errorf("%w: typ must be %s", ErrInvalidToken, TokenType)
	}
	key, ok := v.set.byKID(h.KeyID)
	if !ok {
		return Claims{}, fmt.Errorf("%w: unknown kid", ErrInvalidToken)
	}
	var w wireClaims
	var std jwt.Claims
	if err := tok.Claims(key.Private().Public(), &w, &std); err != nil {
		return Claims{}, fmt.Errorf("%w: %w", ErrInvalidToken, err)
	}
	if w.Expiry == nil {
		return Claims{}, fmt.Errorf("%w: exp is required", ErrInvalidToken)
	}
	expected := jwt.Expected{Issuer: v.issuer, AnyAudience: jwt.Audience{audience}, Time: v.clock.Now()}
	if err := std.ValidateWithLeeway(expected, leeway); err != nil {
		return Claims{}, fmt.Errorf("%w: %w", ErrInvalidToken, err)
	}
	return Claims{
		Issuer: w.Issuer, Subject: w.Subject, Audience: []string(w.Audience),
		ClientID: w.ClientID, Scope: w.Scope, Role: w.Role, Name: w.Name, Login: w.Login, Picture: w.Picture,
		IssuedAt: w.IssuedAt.Time().UTC(), Expiry: w.Expiry.Time().UTC(), ID: w.ID,
	}, nil
}

// ServiceTokenTTL bounds service-to-service tokens (design §6.4).
const ServiceTokenTTL = 60 * time.Second

// SignService mints a short-lived token for Auth's own calls to other
// services, such as account-deletion hooks.
func (i *Issuer) SignService(iss, scope, audience string, now time.Time) (string, error) {
	return i.Sign(Claims{
		Issuer: iss, Subject: "service:auth", Audience: []string{audience},
		ClientID: "auth", Scope: scope, IssuedAt: now, Expiry: now.Add(ServiceTokenTTL),
		ID: uuid.Must(uuid.NewV7()).String(),
	})
}
