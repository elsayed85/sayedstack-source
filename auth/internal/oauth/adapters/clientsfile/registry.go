// Package clientsfile loads the registered OAuth clients from a versioned
// JSON file (v1 has no dynamic registration; design §8.1).
package clientsfile

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strings"

	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
)

type fileClient struct {
	ID             string   `json:"id"`
	Name           string   `json:"name"`
	FirstParty     bool     `json:"first_party"`
	RedirectURIs   []string `json:"redirect_uris"`
	AllowedOrigins []string `json:"allowed_origins"`
	Scopes         []string `json:"scopes"`
	Resources      []string `json:"resources"`
}

type file struct {
	Clients []fileClient `json:"clients"`
}

// Registry is the read-only set of registered clients.
type Registry struct {
	clients map[string]domain.Client
}

var clientID = regexp.MustCompile(`^[a-z][a-z0-9_-]{1,31}$`)

// Load reads and validates path. Unknown fields are rejected so a typo (or a
// secret pasted into the wrong file) fails at startup.
func Load(path string) (*Registry, error) {
	raw, err := os.ReadFile(path) //nolint:gosec // operator-configured path
	if err != nil {
		return nil, fmt.Errorf("clients file: %w", err)
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	var f file
	if err := dec.Decode(&f); err != nil {
		return nil, fmt.Errorf("clients file %s: %w", path, err)
	}
	if len(f.Clients) == 0 {
		return nil, fmt.Errorf("clients file %s: no clients", path)
	}
	reg := &Registry{clients: map[string]domain.Client{}}
	var errs []error
	for _, fc := range f.Clients {
		if _, dup := reg.clients[fc.ID]; dup {
			errs = append(errs, fmt.Errorf("client %q: duplicate id", fc.ID))
			continue
		}
		c, err := toClient(fc)
		if err != nil {
			errs = append(errs, fmt.Errorf("client %q: %w", fc.ID, err))
			continue
		}
		reg.clients[c.ID] = c
	}
	if err := errors.Join(errs...); err != nil {
		return nil, fmt.Errorf("clients file %s: %w", path, err)
	}
	return reg, nil
}

func toClient(fc fileClient) (domain.Client, error) {
	if !clientID.MatchString(fc.ID) {
		return domain.Client{}, errors.New("id must match " + clientID.String())
	}
	if len(fc.RedirectURIs) == 0 {
		return domain.Client{}, errors.New("needs at least one redirect URI")
	}
	for _, u := range fc.RedirectURIs {
		if err := checkRedirectURI(u); err != nil {
			return domain.Client{}, err
		}
	}
	for _, o := range fc.AllowedOrigins {
		if err := checkOrigin(o); err != nil {
			return domain.Client{}, err
		}
	}
	for _, s := range fc.Scopes {
		if !domain.IsClientScope(domain.Scope(s)) {
			return domain.Client{}, fmt.Errorf("scope %q cannot be granted to clients", s)
		}
	}
	if !fc.FirstParty && len(fc.Resources) == 0 {
		return domain.Client{}, errors.New("third-party clients must list resources")
	}
	return domain.Client{
		ID: fc.ID, Name: fc.Name, FirstParty: fc.FirstParty,
		RedirectURIs: fc.RedirectURIs, AllowedOrigins: fc.AllowedOrigins,
		Scopes: domain.ScopesOf(fc.Scopes), Resources: fc.Resources,
	}, nil
}

func isLoopback(host string) bool {
	return host == "localhost" || host == "127.0.0.1" || host == "[::1]"
}

func checkRedirectURI(raw string) error {
	u, err := url.Parse(raw)
	if err != nil || !u.IsAbs() || u.Host == "" {
		return fmt.Errorf("redirect URI %q must be absolute", raw)
	}
	if strings.Contains(raw, "#") {
		return fmt.Errorf("redirect URI %q must not have a fragment", raw)
	}
	if u.Scheme != "https" && (u.Scheme != "http" || !isLoopback(u.Hostname())) {
		return fmt.Errorf("redirect URI %q must use https (http only for localhost)", raw)
	}
	return nil
}

func checkOrigin(raw string) error {
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || u.Path != "" || u.RawQuery != "" || (u.Scheme != "https" && u.Scheme != "http") {
		return fmt.Errorf("allowed origin %q must be scheme://host[:port] with no path", raw)
	}
	return nil
}

// Get returns the client with id.
func (r *Registry) Get(id string) (domain.Client, bool) {
	c, ok := r.clients[id]
	return c, ok
}

// AllOrigins returns every client's allowed origins (for CORS), sorted.
func (r *Registry) AllOrigins() []string {
	seen := map[string]bool{}
	var out []string
	for _, c := range r.clients {
		for _, o := range c.AllowedOrigins {
			if !seen[o] {
				seen[o] = true
				out = append(out, o)
			}
		}
	}
	sort.Strings(out)
	return out
}

// All returns every client (for logout, which clears all refresh cookies).
func (r *Registry) All() []domain.Client {
	out := make([]domain.Client, 0, len(r.clients))
	for _, c := range r.clients {
		out = append(out, c)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}
