// Package keys owns the ES256 signing keys: loading, JWKS publication, and
// signing and verifying access tokens (RFC 9068 JWT profile).
package keys

import (
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"fmt"
	"os"

	"github.com/go-jose/go-jose/v4"
)

// SigningKey is a P-256 private key with its RFC 7638 thumbprint as kid.
type SigningKey struct {
	private *ecdsa.PrivateKey
	kid     string
}

// Generate returns a new P-256 key as PKCS#8 PEM.
func Generate() ([]byte, error) {
	k, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	der, err := x509.MarshalPKCS8PrivateKey(k)
	if err != nil {
		return nil, err
	}
	return pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}), nil
}

// Parse reads a PKCS#8 (or SEC 1 "EC PRIVATE KEY") PEM and accepts only P-256.
func Parse(pemBytes []byte) (*SigningKey, error) {
	block, _ := pem.Decode(pemBytes)
	if block == nil {
		return nil, errors.New("signing key: no PEM block found")
	}
	var key any
	var err error
	switch block.Type {
	case "PRIVATE KEY":
		key, err = x509.ParsePKCS8PrivateKey(block.Bytes)
	case "EC PRIVATE KEY":
		key, err = x509.ParseECPrivateKey(block.Bytes)
	default:
		return nil, fmt.Errorf("signing key: unsupported PEM type %q", block.Type)
	}
	if err != nil {
		return nil, fmt.Errorf("signing key: %w", err)
	}
	ec, ok := key.(*ecdsa.PrivateKey)
	if !ok {
		return nil, errors.New("signing key: must be an ECDSA key")
	}
	if ec.Curve != elliptic.P256() {
		return nil, errors.New("signing key: must use curve P-256 (ES256)")
	}
	thumb, err := (&jose.JSONWebKey{Key: ec.Public()}).Thumbprint(crypto.SHA256)
	if err != nil {
		return nil, fmt.Errorf("signing key thumbprint: %w", err)
	}
	return &SigningKey{private: ec, kid: base64.RawURLEncoding.EncodeToString(thumb)}, nil
}

// KID is the key ID published in JWKS and put in every token header.
func (k *SigningKey) KID() string { return k.kid }

// Private returns the private key (signing only; never serialised).
func (k *SigningKey) Private() *ecdsa.PrivateKey { return k.private }

func (k *SigningKey) publicJWK() jose.JSONWebKey {
	return jose.JSONWebKey{Key: k.private.Public(), KeyID: k.kid, Algorithm: string(jose.ES256), Use: "sig"}
}

// Set is the active signing key plus, during rotation, the previous one,
// which is still published so tokens it signed verify until they expire.
type Set struct {
	active   *SigningKey
	previous *SigningKey
}

// NewSet builds a key set; previous may be nil.
func NewSet(active, previous *SigningKey) *Set { return &Set{active: active, previous: previous} }

// Active returns the key new tokens are signed with.
func (s *Set) Active() *SigningKey { return s.active }

// JWKS returns the public keys, active first.
func (s *Set) JWKS() jose.JSONWebKeySet {
	set := jose.JSONWebKeySet{Keys: []jose.JSONWebKey{s.active.publicJWK()}}
	if s.previous != nil {
		set.Keys = append(set.Keys, s.previous.publicJWK())
	}
	return set
}

func (s *Set) byKID(kid string) (*SigningKey, bool) {
	for _, k := range []*SigningKey{s.active, s.previous} {
		if k != nil && k.kid == kid {
			return k, true
		}
	}
	return nil, false
}

// LoadSet reads the active key and, if previousPath is set, the previous one.
func LoadSet(activePath, previousPath string) (*Set, error) {
	active, err := loadFile(activePath)
	if err != nil {
		return nil, err
	}
	var previous *SigningKey
	if previousPath != "" {
		if previous, err = loadFile(previousPath); err != nil {
			return nil, err
		}
		if previous.kid == active.kid {
			return nil, errors.New("signing keys: active and previous are the same key")
		}
	}
	return NewSet(active, previous), nil
}

func loadFile(path string) (*SigningKey, error) {
	b, err := os.ReadFile(path) //nolint:gosec // path comes from operator configuration
	if err != nil {
		return nil, fmt.Errorf("read signing key %s: %w", path, err)
	}
	k, err := Parse(b)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	return k, nil
}
