// Package secure holds the few cryptographic helpers the service needs for
// opaque credentials (refresh tokens, codes, session cookies).
package secure

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
)

// RandomToken returns 256 bits from the OS CSPRNG, base64url without padding.
func RandomToken() string {
	b := make([]byte, 32)
	// crypto/rand.Read never returns an error on supported platforms (Go 1.24+).
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

// Hash returns SHA-256 of s. Opaque credentials are high-entropy random
// values, so a fast unsalted hash is the right tool: the database only ever
// stores hashes, and a leak of it reveals no usable credential.
func Hash(s string) []byte {
	sum := sha256.Sum256([]byte(s))
	return sum[:]
}

// Equal compares two secrets in constant time. Empty values never match.
func Equal(a, b string) bool {
	if a == "" || b == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}
