// Command authcheck runs a real PKCE sign-in against a deployed Auth and
// verifies the access token with the published JWKS. It acts as the "web"
// client: open the printed URL, sign in, then paste the address the browser
// ends on (the site's callback page, which may show a 404 until the site's
// sign-in is built).
//
//	go run ./cmd/authcheck -issuer https://auth.sayedstack.com
package main

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/go-jose/go-jose/v4"
	"github.com/go-jose/go-jose/v4/jwt"

	"github.com/elsayed85/sayedstack-auth/internal/platform/secure"
)

func main() {
	issuer := flag.String("issuer", "https://auth.sayedstack.com", "Auth issuer URL")
	client := flag.String("client", "web", "client_id")
	redirect := flag.String("redirect", "https://sayedstack.com/auth/callback", "registered redirect URI")
	origin := flag.String("origin", "https://sayedstack.com", "Origin header for /token")
	flag.Parse()
	if err := run(*issuer, *client, *redirect, *origin); err != nil {
		fmt.Fprintln(os.Stderr, "FAIL:", err)
		os.Exit(1)
	}
	fmt.Println("OK: the PKCE flow works and the token verifies against /jwks.json")
}

func authorizeURL(issuer, client, redirect, challenge, state string) string {
	q := url.Values{
		"client_id": {client}, "redirect_uri": {redirect}, "response_type": {"code"},
		"code_challenge": {challenge}, "code_challenge_method": {"S256"},
		"state": {state}, "scope": {"account"}, "resource": {"https://api.sayedstack.com"},
	}
	return issuer + "/authorize?" + q.Encode()
}

func parseCallback(raw, issuer, state string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return "", err
	}
	q := u.Query()
	if q.Get("state") != state {
		return "", errors.New("state does not match")
	}
	if q.Get("iss") != issuer {
		return "", fmt.Errorf("iss is %q, want %q (RFC 9207 mix-up check)", q.Get("iss"), issuer)
	}
	if e := q.Get("error"); e != "" {
		return "", fmt.Errorf("authorization failed: %s: %s", e, q.Get("error_description"))
	}
	if q.Get("code") == "" {
		return "", errors.New("no code in the callback URL")
	}
	return q.Get("code"), nil
}

func run(issuer, client, redirect, origin string) error {
	verifier, state := secure.RandomToken(), secure.RandomToken()
	sum := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(sum[:])

	fmt.Println("1. Open this URL in a browser and sign in:")
	fmt.Println("  ", authorizeURL(issuer, client, redirect, challenge, state))
	fmt.Print("2. Paste the full address the browser ends on: ")
	line, err := bufio.NewReader(os.Stdin).ReadString('\n')
	if err != nil {
		return err
	}
	code, err := parseCallback(line, issuer, state)
	if err != nil {
		return err
	}

	httpc := &http.Client{Timeout: 15 * time.Second}
	form := url.Values{"grant_type": {"authorization_code"}, "client_id": {client}, "code": {code},
		"redirect_uri": {redirect}, "code_verifier": {verifier}}
	ctx := context.Background()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, issuer+"/token", strings.NewReader(form.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Origin", origin)
	resp, err := httpc.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	var tok map[string]any
	if err := json.NewDecoder(resp.Body).Decode(&tok); err != nil {
		return err
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("/token answered %d: %v", resp.StatusCode, tok)
	}
	raw, _ := tok["access_token"].(string)

	jwksReq, err := http.NewRequestWithContext(ctx, http.MethodGet, issuer+"/jwks.json", nil)
	if err != nil {
		return err
	}
	jwksResp, err := httpc.Do(jwksReq)
	if err != nil {
		return err
	}
	defer func() { _ = jwksResp.Body.Close() }()
	var set jose.JSONWebKeySet
	if err := json.NewDecoder(jwksResp.Body).Decode(&set); err != nil {
		return err
	}
	parsed, err := jwt.ParseSigned(raw, []jose.SignatureAlgorithm{jose.ES256})
	if err != nil {
		return err
	}
	matches := set.Key(parsed.Headers[0].KeyID)
	if len(matches) != 1 {
		return fmt.Errorf("kid %q is not in /jwks.json", parsed.Headers[0].KeyID)
	}
	var claims map[string]any
	if err := parsed.Claims(matches[0].Key, &claims); err != nil {
		return fmt.Errorf("signature does not verify: %w", err)
	}
	out, _ := json.MarshalIndent(claims, "   ", "  ")
	fmt.Printf("3. Token claims:\n   %s\n", out)
	return nil
}
