package httpapi

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/google/uuid"

	accountapp "github.com/elsayed85/sayedstack-auth/internal/account/app"
	"github.com/elsayed85/sayedstack-auth/internal/platform/httpx"
	"github.com/elsayed85/sayedstack-auth/internal/scopes"
)

// AccountService is the use-case port behind these handlers.
type AccountService interface {
	Me(ctx context.Context, sub uuid.UUID) (accountapp.UserView, error)
	Export(ctx context.Context, sub uuid.UUID) (accountapp.ExportDocument, error)
	Delete(ctx context.Context, sub uuid.UUID) error
}

// Handlers serves the account endpoints.
type Handlers struct {
	svc       AccountService
	auth      httpx.Middleware
	onDeleted func(http.ResponseWriter)
}

// NewHandlers wires the handlers. audience is Auth's issuer; onDeleted clears
// the browser's session and refresh cookies after a deletion.
func NewHandlers(svc AccountService, v TokenVerifier, audience string, onDeleted func(http.ResponseWriter)) *Handlers {
	return &Handlers{svc: svc, auth: RequireBearer(v, audience, scopes.Account), onDeleted: onDeleted}
}

// Register adds the routes to mux.
func (h *Handlers) Register(mux httpx.Router) {
	wrap := func(f http.HandlerFunc) http.Handler { return httpx.NoStore(h.auth(f)) }
	mux.Handle("GET /v1/me", wrap(h.me))
	mux.Handle("GET /v1/me/export", wrap(h.export))
	mux.Handle("DELETE /v1/me", wrap(h.delete))
}

type identityJSON struct {
	Provider string `json:"provider"`
	Subject  string `json:"subject"`
	Login    string `json:"login"`
	Name     string `json:"name"`
	Picture  string `json:"picture"`
}

// meJSON is the /v1/me contract. login, name and picture match the access
// token's claims; identities lists every linked provider account.
type meJSON struct {
	ID         uuid.UUID      `json:"id"`
	Role       string         `json:"role"`
	Login      string         `json:"login"`
	Name       string         `json:"name"`
	Picture    string         `json:"picture"`
	Identities []identityJSON `json:"identities"`
	CreatedAt  time.Time      `json:"created_at"`
}

func toMeJSON(u accountapp.UserView) meJSON {
	out := meJSON{
		ID: u.ID, Role: u.Role, Login: u.Login, Name: u.Name, Picture: u.Picture,
		Identities: make([]identityJSON, len(u.Identities)), CreatedAt: u.CreatedAt.UTC(),
	}
	for i, id := range u.Identities {
		out.Identities[i] = identityJSON(id)
	}
	return out
}

type signInJSON struct {
	ClientID string    `json:"client_id"`
	Since    time.Time `json:"since"`
}

type exportJSON struct {
	ExportedAt time.Time      `json:"exported_at"`
	Account    meJSON         `json:"account"`
	SignIns    []signInJSON   `json:"sign_ins"`
	Services   map[string]any `json:"services"`
}

func (h *Handlers) me(w http.ResponseWriter, r *http.Request) {
	u, err := h.svc.Me(r.Context(), PrincipalFrom(r.Context()).Subject)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, toMeJSON(u))
}

func (h *Handlers) export(w http.ResponseWriter, r *http.Request) {
	doc, err := h.svc.Export(r.Context(), PrincipalFrom(r.Context()).Subject)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	out := exportJSON{ExportedAt: doc.ExportedAt.UTC(), Account: toMeJSON(doc.Account),
		SignIns: make([]signInJSON, len(doc.SignIns)), Services: map[string]any{}}
	for i, s := range doc.SignIns {
		out.SignIns[i] = signInJSON{ClientID: s.ClientID, Since: s.Since.UTC()}
	}
	for name, raw := range doc.Services {
		out.Services[name] = raw
	}
	w.Header().Set("Content-Disposition", `attachment; filename="sayedstack-account.json"`)
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handlers) delete(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.Delete(r.Context(), PrincipalFrom(r.Context()).Subject); err != nil {
		h.fail(w, r, err)
		return
	}
	h.onDeleted(w)
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handlers) fail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, accountapp.ErrUserGone):
		w.Header().Set("WWW-Authenticate", `Bearer error="invalid_token"`)
		httpx.WriteProblem(w, r, http.StatusUnauthorized, "account-deleted", "Account deleted", "This account no longer exists.")
	case errors.Is(err, accountapp.ErrExportIncomplete):
		httpx.WriteProblem(w, r, http.StatusServiceUnavailable, "export-unavailable", "Export unavailable",
			"A service could not provide its part of the export. Please try again later.")
	default:
		httpx.LoggerFrom(r.Context()).Error("account request failed", "error", err)
		httpx.WriteProblem(w, r, http.StatusInternalServerError, "internal", "Internal server error", "")
	}
}
