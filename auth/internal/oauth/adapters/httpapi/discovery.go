package httpapi

import (
	"net/http"

	"github.com/elsayed85/sayedstack-auth/internal/keys"
	"github.com/elsayed85/sayedstack-auth/internal/oauth/domain"
	"github.com/elsayed85/sayedstack-auth/internal/platform/httpx"
)

// Metadata is the RFC 8414 authorization server metadata document.
type Metadata struct {
	Issuer                                 string   `json:"issuer"`
	AuthorizationEndpoint                  string   `json:"authorization_endpoint"`
	TokenEndpoint                          string   `json:"token_endpoint"`
	RevocationEndpoint                     string   `json:"revocation_endpoint"`
	JWKSURI                                string   `json:"jwks_uri"`
	ResponseTypesSupported                 []string `json:"response_types_supported"`
	GrantTypesSupported                    []string `json:"grant_types_supported"`
	CodeChallengeMethodsSupported          []string `json:"code_challenge_methods_supported"`
	TokenEndpointAuthMethodsSupported      []string `json:"token_endpoint_auth_methods_supported"`
	RevocationEndpointAuthMethodsSupported []string `json:"revocation_endpoint_auth_methods_supported"`
	ScopesSupported                        []string `json:"scopes_supported"`
	AuthorizationResponseISSParameter      bool     `json:"authorization_response_iss_parameter_supported"`
}

// DiscoveryHandlers serves metadata and JWKS.
type DiscoveryHandlers struct {
	metadata Metadata
	keys     *keys.Set
}

// NewDiscoveryHandlers builds the metadata for issuer.
func NewDiscoveryHandlers(issuer string, set *keys.Set) *DiscoveryHandlers {
	return &DiscoveryHandlers{keys: set, metadata: Metadata{
		Issuer:                                 issuer,
		AuthorizationEndpoint:                  issuer + "/authorize",
		TokenEndpoint:                          issuer + "/token",
		RevocationEndpoint:                     issuer + "/revoke",
		JWKSURI:                                issuer + "/jwks.json",
		ResponseTypesSupported:                 []string{"code"},
		GrantTypesSupported:                    []string{"authorization_code", "refresh_token"},
		CodeChallengeMethodsSupported:          []string{"S256"},
		TokenEndpointAuthMethodsSupported:      []string{"none"},
		RevocationEndpointAuthMethodsSupported: []string{"none"},
		ScopesSupported:                        domain.ClientScopes().Strings(),
		AuthorizationResponseISSParameter:      true,
	}}
}

// Register adds the routes to mux.
func (h *DiscoveryHandlers) Register(mux httpx.Router) {
	mux.Handle("GET /.well-known/oauth-authorization-server", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "public, max-age=300")
		httpx.WriteJSON(w, http.StatusOK, h.metadata)
	}))
	mux.Handle("GET /jwks.json", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "public, max-age=300")
		httpx.WriteJSON(w, http.StatusOK, h.keys.JWKS())
	}))
}
