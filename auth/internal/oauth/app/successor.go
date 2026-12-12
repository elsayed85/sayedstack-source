package app

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
)

// Successor derives the refresh token that replaces parent. Deriving it
// (instead of drawing a random value) lets a request inside the grace window
// receive the same successor without the database ever holding a token in
// plaintext: computing it needs both the parent token and the server key.
func Successor(key []byte, parent string) string {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte("rt/v1/successor\x00"))
	mac.Write([]byte(parent))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}
