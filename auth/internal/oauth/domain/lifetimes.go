package domain

import "time"

// Lifetimes (design §6.3 and the brief's open items; see ADR 0009).
const (
	AccessTokenTTL  = 10 * time.Minute
	CodeTTL         = 60 * time.Second
	AuthRequestTTL  = 10 * time.Minute
	RefreshTokenTTL = 30 * 24 * time.Hour // each token, from its issue (sliding)
	FamilyMaxAge    = 90 * 24 * time.Hour // hard cap; then the user signs in again
	SessionTTL      = 30 * 24 * time.Hour
	RefreshGrace    = 30 * time.Second

	// DeadFamilyRetention is how long expired or revoked families (and their
	// tokens) are kept, so late reuse is still recognised, before purging.
	DeadFamilyRetention = 7 * 24 * time.Hour
)

// RevocationReason records why a family was revoked (refresh_token_families.revoked_reason).
type RevocationReason string

// Revocation reasons.
const (
	RevokedCodeReuse   RevocationReason = "code_reuse"
	RevokedTokenReuse  RevocationReason = "refresh_token_reuse"
	RevokedByClient    RevocationReason = "revoked_by_client"
	RevokedLogout      RevocationReason = "logout"
	RevokedAccountGone RevocationReason = "account_deleted"
)
