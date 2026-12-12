package domain_test

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/account/domain"
)

func TestBackoff_DoublesAndCaps(t *testing.T) {
	mid := func() float64 { return 0.5 } // no jitter
	require.Equal(t, time.Minute, domain.Backoff(1, mid))
	require.Equal(t, 2*time.Minute, domain.Backoff(2, mid))
	require.Equal(t, 8*time.Minute, domain.Backoff(4, mid))
	require.Equal(t, 6*time.Hour, domain.Backoff(10, mid))
	require.Equal(t, 6*time.Hour, domain.Backoff(1000, mid), "no overflow")
	require.Equal(t, time.Minute, domain.Backoff(0, mid))
}

func TestBackoff_JitterWithin20Percent(t *testing.T) {
	require.Equal(t, 48*time.Second, domain.Backoff(1, func() float64 { return 0 }))
	require.Equal(t, 72*time.Second, domain.Backoff(1, func() float64 { return 1 }))
}
