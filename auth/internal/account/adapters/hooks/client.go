// Package hooks calls other services' internal account endpoints
// (deletion and export) with short-lived service tokens (design §6.4).
package hooks

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/elsayed85/sayedstack-auth/internal/scopes"
	"github.com/google/uuid"
)

// TokenSource mints a service token for scope.
type TokenSource func(scope string) (string, error)

// Client implements accountapp.HookClient.
type Client struct {
	http  *http.Client
	token TokenSource
}

// New returns a Client. The http.Client should have a timeout.
func New(c *http.Client, token TokenSource) *Client { return &Client{http: c, token: token} }

const maxExportBytes = 10 << 20

func (c *Client) do(ctx context.Context, method, url, scope string, body io.Reader) (*http.Response, error) {
	tok, err := c.token(scope)
	if err != nil {
		return nil, fmt.Errorf("service token: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, method, url, body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		_ = resp.Body.Close()
		return nil, fmt.Errorf("%s %s: status %d", method, url, resp.StatusCode)
	}
	return resp, nil
}

// DeleteUser asks a service to delete everything it holds for sub. The
// receiver must be idempotent: a retry after a lost response is normal.
func (c *Client) DeleteUser(ctx context.Context, url string, sub uuid.UUID) error {
	body, _ := json.Marshal(map[string]string{"sub": sub.String()})
	resp, err := c.do(ctx, http.MethodPost, url, scopes.UsersDelete, bytes.NewReader(body))
	if err != nil {
		return err
	}
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 1<<16))
	return resp.Body.Close()
}

// ExportUser fetches a service's export for sub. url may contain {sub}.
func (c *Client) ExportUser(ctx context.Context, url string, sub uuid.UUID) (json.RawMessage, error) {
	resp, err := c.do(ctx, http.MethodGet, strings.ReplaceAll(url, "{sub}", sub.String()), scopes.UsersExport, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxExportBytes))
	if err != nil {
		return nil, err
	}
	if !json.Valid(data) {
		return nil, errors.New("export hook returned invalid JSON")
	}
	return data, nil
}
