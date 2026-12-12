package secure_test

import (
	"encoding/base64"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/platform/secure"
)

func TestRandomToken_Is256BitBase64URL(t *testing.T) {
	tok := secure.RandomToken()
	raw, err := base64.RawURLEncoding.DecodeString(tok)
	require.NoError(t, err)
	require.Len(t, raw, 32)
	require.NotEqual(t, tok, secure.RandomToken())
}

func TestHash_IsSHA256AndDeterministic(t *testing.T) {
	require.Len(t, secure.Hash("abc"), 32)
	require.Equal(t, secure.Hash("abc"), secure.Hash("abc"))
	require.NotEqual(t, secure.Hash("abc"), secure.Hash("abd"))
}

func TestEqual(t *testing.T) {
	require.True(t, secure.Equal("same", "same"))
	require.False(t, secure.Equal("same", "diff"))
	require.False(t, secure.Equal("", "x"))
	require.False(t, secure.Equal("", ""), "empty values never match, so a missing cookie can't equal a missing param")
}
