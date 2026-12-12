package clock_test

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
)

func TestFake_AdvanceMovesNow(t *testing.T) {
	start := time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC)
	c := clock.NewFake(start)
	require.Equal(t, start, c.Now())
	c.Advance(61 * time.Second)
	require.Equal(t, start.Add(61*time.Second), c.Now())
}

func TestSystem_IsUTC(t *testing.T) {
	require.Equal(t, time.UTC, clock.System{}.Now().Location())
}
