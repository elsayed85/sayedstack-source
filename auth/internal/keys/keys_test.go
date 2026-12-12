package keys_test

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/go-jose/go-jose/v4"
	"github.com/go-jose/go-jose/v4/jwt"
	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/keys"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
)

const (
	issuer = "https://auth.sayedstack.com"
	apiAud = "https://api.sayedstack.com"
)

var t0 = time.Date(2026, 12, 5, 12, 0, 0, 0, time.UTC)

func newKey(t *testing.T) *keys.SigningKey {
	t.Helper()
	pemBytes, err := keys.Generate()
	require.NoError(t, err)
	k, err := keys.Parse(pemBytes)
	require.NoError(t, err)
	return k
}

func pkcs8PEM(t *testing.T, key any) []byte {
	t.Helper()
	der, err := x509.MarshalPKCS8PrivateKey(key)
	require.NoError(t, err)
	return pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})
}

func claims() keys.Claims {
	return keys.Claims{
		Issuer: issuer, Subject: "0193a0f4-0000-7000-8000-000000000001",
		Audience: []string{apiAud, issuer}, ClientID: "web", Scope: "account votes:write",
		Role: "member", Name: "Ada", Login: "ada", Picture: "https://avatars.githubusercontent.com/u/1",
		IssuedAt: t0, Expiry: t0.Add(10 * time.Minute), ID: "jti-1",
	}
}

func TestGenerate_IsP256PKCS8(t *testing.T) {
	pemBytes, err := keys.Generate()
	require.NoError(t, err)
	block, _ := pem.Decode(pemBytes)
	require.Equal(t, "PRIVATE KEY", block.Type)
	k, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	require.NoError(t, err)
	require.Equal(t, elliptic.P256(), k.(*ecdsa.PrivateKey).Curve)
}

func TestParse_RejectsP384AndRSA(t *testing.T) {
	p384, _ := ecdsa.GenerateKey(elliptic.P384(), rand.Reader)
	_, err := keys.Parse(pkcs8PEM(t, p384))
	require.ErrorContains(t, err, "P-256")

	rsaKey, _ := rsa.GenerateKey(rand.Reader, 2048)
	_, err = keys.Parse(pkcs8PEM(t, rsaKey))
	require.ErrorContains(t, err, "ECDSA")

	_, err = keys.Parse([]byte("not pem"))
	require.Error(t, err)
}

func TestKID_IsStableThumbprint(t *testing.T) {
	pemBytes, err := keys.Generate()
	require.NoError(t, err)
	a, _ := keys.Parse(pemBytes)
	b, _ := keys.Parse(pemBytes)
	require.Equal(t, a.KID(), b.KID())
	require.Len(t, a.KID(), 43, "base64url SHA-256 thumbprint")
	require.NotEqual(t, a.KID(), newKey(t).KID())
}

func TestJWKS_ContainsActiveAndPreviousWithoutPrivateParts(t *testing.T) {
	active, previous := newKey(t), newKey(t)
	set := keys.NewSet(active, previous)
	raw, err := json.Marshal(set.JWKS())
	require.NoError(t, err)
	require.NotContains(t, string(raw), `"d"`)

	var doc struct {
		Keys []map[string]string `json:"keys"`
	}
	require.NoError(t, json.Unmarshal(raw, &doc))
	require.Len(t, doc.Keys, 2)
	require.Equal(t, active.KID(), doc.Keys[0]["kid"])
	require.Equal(t, previous.KID(), doc.Keys[1]["kid"])
	for _, k := range doc.Keys {
		require.Equal(t, "EC", k["kty"])
		require.Equal(t, "P-256", k["crv"])
		require.Equal(t, "ES256", k["alg"])
		require.Equal(t, "sig", k["use"])
	}
	require.Len(t, keys.NewSet(active, nil).JWKS().Keys, 1)
}

func TestSignVerify_RoundTrip(t *testing.T) {
	set := keys.NewSet(newKey(t), nil)
	raw, err := keys.NewIssuer(set).Sign(claims())
	require.NoError(t, err)

	tok, err := jwt.ParseSigned(raw, []jose.SignatureAlgorithm{jose.ES256})
	require.NoError(t, err)
	require.Equal(t, set.Active().KID(), tok.Headers[0].KeyID)
	require.Equal(t, "at+jwt", tok.Headers[0].ExtraHeaders["typ"])

	got, err := keys.NewVerifier(set, issuer, clock.NewFake(t0.Add(time.Minute))).Verify(raw, apiAud)
	require.NoError(t, err)
	require.Equal(t, claims(), got)
}

func TestSign_AudienceIsAlwaysAnArray(t *testing.T) {
	set := keys.NewSet(newKey(t), nil)
	c := claims()
	c.Audience = []string{apiAud}
	raw, err := keys.NewIssuer(set).Sign(c)
	require.NoError(t, err)
	payload := decodePayload(t, raw)
	require.IsType(t, []any{}, payload["aud"])
}

func decodePayload(t *testing.T, raw string) map[string]any {
	t.Helper()
	tok, err := jose.ParseSignedCompact(raw, []jose.SignatureAlgorithm{jose.ES256})
	require.NoError(t, err)
	var m map[string]any
	require.NoError(t, json.Unmarshal(tok.UnsafePayloadWithoutVerification(), &m))
	return m
}

func TestVerify_Rejections(t *testing.T) {
	key := newKey(t)
	set := keys.NewSet(key, nil)
	signer := keys.NewIssuer(set)
	good, err := signer.Sign(claims())
	require.NoError(t, err)

	other := keys.NewIssuer(keys.NewSet(newKey(t), nil))
	unknownKID, _ := other.Sign(claims())

	wrongIss := claims()
	wrongIss.Issuer = "https://evil.example"
	wrongIssRaw, _ := signer.Sign(wrongIss)

	cases := map[string]struct {
		raw string
		aud string
		now time.Time
	}{
		"wrong audience":  {good, "https://other.sayedstack.com", t0},
		"expired":         {good, apiAud, t0.Add(10*time.Minute + 6*time.Second)},
		"not yet valid":   {good, apiAud, t0.Add(-time.Minute)},
		"wrong issuer":    {wrongIssRaw, apiAud, t0},
		"unknown kid":     {unknownKID, apiAud, t0},
		"alg none":        {algNone(t), apiAud, t0},
		"hs256 confusion": {hs256WithPublicKey(t, key), apiAud, t0},
		"tampered":        {tamper(good), apiAud, t0},
		"garbage":         {"a.b.c", apiAud, t0},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := keys.NewVerifier(set, issuer, clock.NewFake(tc.now)).Verify(tc.raw, tc.aud)
			require.Error(t, err)
		})
	}
}

func TestVerify_ToleratesSmallClockSkew(t *testing.T) {
	set := keys.NewSet(newKey(t), nil)
	raw, _ := keys.NewIssuer(set).Sign(claims())
	_, err := keys.NewVerifier(set, issuer, clock.NewFake(t0.Add(10*time.Minute+4*time.Second))).Verify(raw, apiAud)
	require.NoError(t, err)
}

func TestVerify_RejectsWrongTyp(t *testing.T) {
	key := newKey(t)
	set := keys.NewSet(key, nil)
	opts := (&jose.SignerOptions{}).WithType("JWT").WithHeader(jose.HeaderKey("kid"), key.KID())
	s, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.ES256, Key: key.Private()}, opts)
	require.NoError(t, err)
	raw, err := jwt.Signed(s).Claims(map[string]any{"iss": issuer, "aud": []string{apiAud}, "exp": t0.Add(time.Hour).Unix()}).Serialize()
	require.NoError(t, err)
	_, err = keys.NewVerifier(set, issuer, clock.NewFake(t0)).Verify(raw, apiAud)
	require.ErrorContains(t, err, "typ")
}

func TestVerify_AcceptsTokenSignedByPreviousKey(t *testing.T) {
	old, current := newKey(t), newKey(t)
	raw, err := keys.NewIssuer(keys.NewSet(old, nil)).Sign(claims())
	require.NoError(t, err)
	_, err = keys.NewVerifier(keys.NewSet(current, old), issuer, clock.NewFake(t0)).Verify(raw, apiAud)
	require.NoError(t, err)
}

func algNone(t *testing.T) string {
	t.Helper()
	enc := func(s string) string { return base64.RawURLEncoding.EncodeToString([]byte(s)) }
	return enc(`{"alg":"none","typ":"at+jwt"}`) + "." + enc(`{"iss":"`+issuer+`","aud":["`+apiAud+`"]}`) + "."
}

func hs256WithPublicKey(t *testing.T, key *keys.SigningKey) string {
	t.Helper()
	pub, err := x509.MarshalPKIXPublicKey(key.Private().Public())
	require.NoError(t, err)
	opts := (&jose.SignerOptions{}).WithType("at+jwt").WithHeader(jose.HeaderKey("kid"), key.KID())
	s, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.HS256, Key: pub}, opts)
	require.NoError(t, err)
	raw, err := jwt.Signed(s).Claims(map[string]any{"iss": issuer, "aud": []string{apiAud}, "exp": t0.Add(time.Hour).Unix()}).Serialize()
	require.NoError(t, err)
	return raw
}

func tamper(raw string) string {
	parts := strings.Split(raw, ".")
	payload := []byte(parts[1])
	payload[5] ^= 1
	parts[1] = string(payload)
	return strings.Join(parts, ".")
}

func TestLoadSet_ReadsActiveAndOptionalPrevious(t *testing.T) {
	dir := t.TempDir()
	write := func(name string) string {
		pemBytes, err := keys.Generate()
		require.NoError(t, err)
		path := dir + "/" + name
		require.NoError(t, os.WriteFile(path, pemBytes, 0o600))
		return path
	}
	active, previous := write("a.pem"), write("b.pem")

	set, err := keys.LoadSet(active, "")
	require.NoError(t, err)
	require.Len(t, set.JWKS().Keys, 1)

	set, err = keys.LoadSet(active, previous)
	require.NoError(t, err)
	require.Len(t, set.JWKS().Keys, 2)

	_, err = keys.LoadSet(dir+"/missing.pem", "")
	require.ErrorContains(t, err, "missing.pem")

	_, err = keys.LoadSet(active, active)
	require.ErrorContains(t, err, "same key")
}

func TestSignService_InternalAudienceAndScope(t *testing.T) {
	set := keys.NewSet(newKey(t), nil)
	internal := "https://api.sayedstack.com/internal"
	raw, err := keys.NewIssuer(set).SignService(issuer, "users:delete", internal, t0)
	require.NoError(t, err)
	c, err := keys.NewVerifier(set, issuer, clock.NewFake(t0.Add(30*time.Second))).Verify(raw, internal)
	require.NoError(t, err)
	require.Equal(t, "service:auth", c.Subject)
	require.Equal(t, "auth", c.ClientID)
	require.Equal(t, "users:delete", c.Scope)
	require.Equal(t, []string{internal}, c.Audience)
	require.Equal(t, t0.Add(60*time.Second), c.Expiry)
	require.NotEmpty(t, c.ID)
	_, err = keys.NewVerifier(set, issuer, clock.NewFake(t0)).Verify(raw, apiAud)
	require.Error(t, err, "a service token is not valid for the public API")
}

func TestClaims_HasScopeMatchesWholeWords(t *testing.T) {
	c := keys.Claims{Scope: "account  votes:write"}
	require.True(t, c.HasScope("account"))
	require.True(t, c.HasScope("votes:write"))
	require.False(t, c.HasScope("votes"))
	require.False(t, c.HasScope(""))
	require.False(t, keys.Claims{}.HasScope("account"))
}
