package domain

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"regexp"
)

var (
	verifierPattern  = regexp.MustCompile(`^[A-Za-z0-9\-._~]{43,128}$`)
	challengePattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
)

// ValidChallenge reports whether c looks like an S256 challenge
// (base64url of a SHA-256 digest, 43 characters).
func ValidChallenge(c string) bool { return challengePattern.MatchString(c) }

// VerifyPKCE checks verifier against an S256 challenge (RFC 7636 §4.6).
// Only S256 exists here; "plain" is refused at /authorize.
func VerifyPKCE(verifier, challenge string) bool {
	if !verifierPattern.MatchString(verifier) || !ValidChallenge(challenge) {
		return false
	}
	sum := sha256.Sum256([]byte(verifier))
	computed := base64.RawURLEncoding.EncodeToString(sum[:])
	return subtle.ConstantTimeCompare([]byte(computed), []byte(challenge)) == 1
}
