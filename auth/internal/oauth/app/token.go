package app

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/clock"
	"github.com/elsayed85/sayedstack-auth/internal/platform/secure"
)

// TokenServiceStore is the persistence the token endpoint needs.
type TokenServiceStore interface {
	CodeStore
	TokenStore
	SessionStore
}

// TokenServiceDeps wires a TokenService.
type TokenServiceDeps struct {
	Issuer     string
	Clients    domain.ClientLookup
	Users      UserDirectory
	Store      TokenServiceStore
	Tx         Transactor
	Clock      clock.Clock
	Signer     AccessTokenSigner
	RefreshKey []byte
}

// TokenService implements the token, revocation and logout use cases.
type TokenService struct{ d TokenServiceDeps }

// NewTokenService returns a TokenService.
func NewTokenService(d TokenServiceDeps) *TokenService { return &TokenService{d: d} }

// ExchangeInput is an authorization_code grant request.
type ExchangeInput struct {
	ClientID    string
	Code        string
	RedirectURI string
	Verifier    string
}

// TokenResult is a successful grant.
type TokenResult struct {
	Client           domain.Client
	AccessToken      string
	ExpiresIn        int
	Scope            domain.ScopeSet
	RefreshToken     string
	RefreshExpiresAt time.Time
}

func invalidGrant(desc string) error { return domain.NewOAuthError(domain.ErrCodeInvalidGrant, desc) }

var errSessionEnded = invalidGrant("The sign-in session that issued this code has ended.")

// maxGraceChain bounds how many rotations a grace-window replay follows.
// Each link was rotated within RefreshGrace, so a real chain is short.
const maxGraceChain = 8

func (s *TokenService) client(id string) (domain.Client, error) {
	c, ok := s.d.Clients.Get(id)
	if !ok {
		return domain.Client{}, domain.NewOAuthError(domain.ErrCodeInvalidClient, "Unknown client.")
	}
	return c, nil
}

// ExchangeCode redeems an authorization code. The code row is locked for the
// whole transaction, so two concurrent redemptions cannot both succeed. A
// second redemption revokes the family the first one produced (OAuth 2.1
// §4.1.3): someone else may have intercepted the code.
func (s *TokenService) ExchangeCode(ctx context.Context, in ExchangeInput) (TokenResult, error) {
	client, err := s.client(in.ClientID)
	if err != nil {
		return TokenResult{}, err
	}
	if in.Code == "" {
		return TokenResult{}, domain.NewOAuthError(domain.ErrCodeInvalidRequest, "code is required.")
	}
	var result TokenResult
	var grantErr error // committed outcomes that are still failures
	err = s.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		now := s.d.Clock.Now()
		codeHash := secure.Hash(in.Code)
		// Lock the issuing session before the code, the order Logout uses,
		// so a code redeemed during logout either ends up in a family that
		// Logout revokes or is refused here.
		sessionID, err := s.d.Store.PeekCodeSession(ctx, codeHash)
		if errors.Is(err, ErrNotFound) {
			grantErr = invalidGrant("The authorization code is invalid.")
			return nil
		}
		if err != nil {
			return err
		}
		if !sessionID.Valid {
			grantErr = errSessionEnded
			return nil
		}
		if err := s.d.Store.ShareLockSession(ctx, sessionID.UUID); errors.Is(err, ErrNotFound) {
			grantErr = errSessionEnded
			return nil
		} else if err != nil {
			return err
		}
		code, err := s.d.Store.LockCode(ctx, codeHash)
		if errors.Is(err, ErrNotFound) {
			grantErr = invalidGrant("The authorization code is invalid.")
			return nil
		}
		if err != nil {
			return err
		}
		if code.SessionID != sessionID {
			grantErr = errSessionEnded
			return nil
		}
		if code.UsedAt != nil {
			if code.FamilyID.Valid {
				if err := s.d.Store.RevokeFamily(ctx, code.FamilyID.UUID, now, domain.RevokedCodeReuse); err != nil {
					return err
				}
			}
			grantErr = invalidGrant("The authorization code was already used.")
			return nil
		}
		switch {
		case code.ExpiredAt(now):
			grantErr = invalidGrant("The authorization code has expired.")
		case code.ClientID != client.ID:
			grantErr = invalidGrant("The authorization code was issued to another client.")
		case code.RedirectURI != in.RedirectURI:
			grantErr = invalidGrant("redirect_uri does not match the authorization request.")
		case !domain.VerifyPKCE(in.Verifier, code.CodeChallenge):
			grantErr = invalidGrant("PKCE verification failed.")
		}
		if grantErr != nil {
			return nil
		}
		profile, err := s.d.Users.Lookup(ctx, code.UserID)
		if errors.Is(err, ErrUnknownUser) {
			grantErr = invalidGrant("The account no longer exists.")
			return nil
		}
		if err != nil {
			return err
		}

		family := domain.Family{
			ID: uuid.Must(uuid.NewV7()), UserID: code.UserID, SessionID: code.SessionID, ClientID: client.ID,
			Scope: code.Scope, Audience: code.Audience, CreatedAt: now, ExpiresAt: now.Add(domain.FamilyMaxAge),
		}
		if err := s.d.Store.CreateFamily(ctx, family); err != nil {
			return err
		}
		refresh := secure.RandomToken()
		tok := domain.RefreshToken{ID: uuid.Must(uuid.NewV7()), FamilyID: family.ID, IssuedAt: now, ExpiresAt: domain.NextExpiry(family, now)}
		if err := s.d.Store.CreateRefreshToken(ctx, tok, secure.Hash(refresh)); err != nil {
			return err
		}
		if err := s.d.Store.MarkCodeUsed(ctx, code.ID, now, family.ID); err != nil {
			return err
		}
		result, err = s.issue(client, family, profile, refresh, tok.ExpiresAt, now)
		return err
	})
	if err != nil {
		return TokenResult{}, fmt.Errorf("exchange code: %w", err)
	}
	if grantErr != nil {
		return TokenResult{}, grantErr
	}
	return result, nil
}

// Refresh rotates a refresh token (design §6.3). Racing requests are
// serialised by the row lock; the losers land in the grace window and get
// the same successor.
func (s *TokenService) Refresh(ctx context.Context, clientID, refreshToken string) (TokenResult, error) {
	client, err := s.client(clientID)
	if err != nil {
		return TokenResult{}, err
	}
	if refreshToken == "" {
		return TokenResult{}, invalidGrant("No refresh token was presented.")
	}
	var result TokenResult
	var grantErr error
	err = s.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		now := s.d.Clock.Now()
		tok, err := s.d.Store.LockRefreshToken(ctx, secure.Hash(refreshToken))
		if errors.Is(err, ErrNotFound) {
			grantErr = invalidGrant("The refresh token is invalid.")
			return nil
		}
		if err != nil {
			return err
		}
		family, err := s.d.Store.LockFamily(ctx, tok.FamilyID)
		if err != nil {
			return err
		}
		if family.ClientID != client.ID {
			grantErr = invalidGrant("The refresh token was issued to another client.")
			return nil
		}

		successor := Successor(s.d.RefreshKey, refreshToken)
		var successorExpiry time.Time
		switch domain.DecideRefresh(tok, family, now) {
		case domain.DecisionInvalid:
			grantErr = invalidGrant("The refresh token has expired or was revoked.")
			return nil
		case domain.DecisionReuseDetected:
			if err := s.d.Store.RevokeFamily(ctx, family.ID, now, domain.RevokedTokenReuse); err != nil {
				return err
			}
			grantErr = invalidGrant("The refresh token was already used.")
			return nil
		case domain.DecisionReplayInGrace:
			head, exp, err := s.liveHead(ctx, family.ID, successor, now)
			if errors.Is(err, errNoLiveHead) {
				grantErr = invalidGrant("The refresh token is no longer valid.")
				return nil
			}
			if err != nil {
				return err
			}
			successor, successorExpiry = head, exp
		case domain.DecisionRotate:
			next := domain.RefreshToken{
				ID: uuid.Must(uuid.NewV7()), FamilyID: family.ID, ParentID: uuid.NullUUID{UUID: tok.ID, Valid: true},
				IssuedAt: now, ExpiresAt: domain.NextExpiry(family, now),
			}
			if err := s.d.Store.CreateRefreshToken(ctx, next, secure.Hash(successor)); err != nil {
				return err
			}
			if err := s.d.Store.MarkRotated(ctx, tok.ID, now, next.ID); err != nil {
				return err
			}
			successorExpiry = next.ExpiresAt
		}

		profile, err := s.d.Users.Lookup(ctx, family.UserID)
		if errors.Is(err, ErrUnknownUser) {
			grantErr = invalidGrant("The account no longer exists.")
			return nil
		}
		if err != nil {
			return err
		}
		result, err = s.issue(client, family, profile, successor, successorExpiry, now)
		return err
	})
	if err != nil {
		return TokenResult{}, fmt.Errorf("refresh: %w", err)
	}
	if grantErr != nil {
		return TokenResult{}, grantErr
	}
	return result, nil
}

var errNoLiveHead = errors.New("no live successor")

// liveHead follows a rotation chain from token to the first link that has not
// been rotated yet. Another tab may have rotated the successor already;
// handing back a spent link would roll that browser's cookie back and trip
// reuse detection at its next refresh. errNoLiveHead means the chain cannot
// be followed (REFRESH_TOKEN_KEY changed, or a link left the grace window).
func (s *TokenService) liveHead(ctx context.Context, familyID uuid.UUID, token string, now time.Time) (string, time.Time, error) {
	for range maxGraceChain {
		t, err := s.d.Store.LockRefreshToken(ctx, secure.Hash(token))
		if errors.Is(err, ErrNotFound) {
			return "", time.Time{}, errNoLiveHead
		}
		if err != nil {
			return "", time.Time{}, err
		}
		if t.FamilyID != familyID {
			return "", time.Time{}, errNoLiveHead
		}
		if t.RotatedAt == nil {
			return token, t.ExpiresAt, nil
		}
		if now.Sub(*t.RotatedAt) > domain.RefreshGrace {
			return "", time.Time{}, errNoLiveHead
		}
		token = Successor(s.d.RefreshKey, token)
	}
	return "", time.Time{}, errNoLiveHead
}

// issue signs an access token. Scope is re-intersected with the user's
// current role, so a demotion takes effect at the next refresh.
func (s *TokenService) issue(client domain.Client, f domain.Family, u UserProfile, refresh string, refreshExp, now time.Time) (TokenResult, error) {
	scope := f.Scope.Intersect(domain.RoleScopes(u.Role))
	raw, err := s.d.Signer.Sign(AccessToken{
		ID: uuid.Must(uuid.NewV7()), Subject: u.ID, ClientID: client.ID, Audience: f.Audience, Scope: scope,
		Role: u.Role, Name: u.Name, Login: u.Login, Picture: u.Picture,
		IssuedAt: now, ExpiresAt: now.Add(domain.AccessTokenTTL),
	})
	if err != nil {
		return TokenResult{}, fmt.Errorf("sign access token: %w", err)
	}
	return TokenResult{
		Client: client, AccessToken: raw, ExpiresIn: int(domain.AccessTokenTTL.Seconds()), Scope: scope,
		RefreshToken: refresh, RefreshExpiresAt: refreshExp,
	}, nil
}

// Revoke revokes the family of a refresh token issued to clientID (RFC 7009).
// Unknown tokens, other clients' tokens and access tokens (self-contained
// JWTs that expire in minutes) are ignored, as the RFC allows.
func (s *TokenService) Revoke(ctx context.Context, clientID, token string) error {
	if _, err := s.client(clientID); err != nil {
		return err
	}
	if token == "" {
		return nil
	}
	return s.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		tok, err := s.d.Store.LockRefreshToken(ctx, secure.Hash(token))
		if errors.Is(err, ErrNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		family, err := s.d.Store.LockFamily(ctx, tok.FamilyID)
		if err != nil {
			return err
		}
		if family.ClientID != clientID {
			return nil
		}
		return s.d.Store.RevokeFamily(ctx, family.ID, s.d.Clock.Now(), domain.RevokedByClient)
	})
}

// Logout ends an Auth session and revokes every refresh-token family that
// was started from it, across all clients in this browser.
func (s *TokenService) Logout(ctx context.Context, sessionToken string) error {
	if sessionToken == "" {
		return nil
	}
	return s.d.Tx.WithinTx(ctx, func(ctx context.Context) error {
		hash := secure.Hash(sessionToken)
		// Exclusive lock first: a concurrent code redemption holds or waits
		// for a share lock on this row, so its family is either visible to
		// the revoke below or refused (see ExchangeCode).
		sess, err := s.d.Store.LockSessionForLogout(ctx, hash)
		if errors.Is(err, ErrNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		// Revoke first: deleting the session nulls families.session_id.
		if err := s.d.Store.RevokeFamiliesBySession(ctx, sess.ID, s.d.Clock.Now(), domain.RevokedLogout); err != nil {
			return err
		}
		_, err = s.d.Store.DeleteSession(ctx, hash)
		if errors.Is(err, ErrNotFound) {
			return nil
		}
		return err
	})
}
