package httpapi

import (
	"bytes"
	"embed"
	"html/template"
	"io/fs"
	"net/http"
	"net/url"
	"strings"

	"github.com/elsayed85/sayedstack-auth/internal/platform/httpx"
)

//go:embed templates/*.html
var templateFS embed.FS

//go:embed static
var staticFS embed.FS

// pageCSP allows only this origin's stylesheet and images, no scripts, no
// framing (clickjacking) and no form posts elsewhere.
const pageCSP = "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"

// providerLooks holds optional per-provider details for the sign-in page.
// A provider without an entry gets a plain "Continue with <name>" button.
var providerLooks = map[string]struct {
	Icon template.HTML
	Note string
}{
	"github": {
		Icon: `<svg aria-hidden="true" viewBox="0 0 16 16" width="20" height="20"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>`,
		Note: "No access to your GitHub repositories.",
	},
}

// Pages renders the sign-in and error pages.
type Pages struct {
	tpl       *template.Template
	homeURL   string
	homeLabel string
}

// NewPages parses the embedded templates. homeURL is where "back" links go;
// they are labelled with its host name.
func NewPages(homeURL string) (*Pages, error) {
	tpl, err := template.ParseFS(templateFS, "templates/*.html")
	if err != nil {
		return nil, err
	}
	label := homeURL
	if u, err := url.Parse(homeURL); err == nil && u.Host != "" {
		label = strings.TrimPrefix(u.Host, "www.")
	}
	return &Pages{tpl: tpl, homeURL: homeURL, homeLabel: label}, nil
}

func (p *Pages) render(w http.ResponseWriter, r *http.Request, status int, name string, data map[string]any) {
	data["HomeURL"] = p.homeURL
	data["HomeLabel"] = p.homeLabel
	var buf bytes.Buffer
	if err := p.tpl.ExecuteTemplate(&buf, name, data); err != nil {
		httpx.LoggerFrom(r.Context()).Error("render page", "template", name, "error", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Content-Security-Policy", pageCSP)
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = buf.WriteTo(w)
}

// SignIn renders the sign-in page for a pending request.
func (p *Pages) SignIn(w http.ResponseWriter, r *http.Request, clientName string, choices []SignInChoice) {
	for i := range choices {
		look := providerLooks[choices[i].ID]
		choices[i].Icon, choices[i].Note = look.Icon, look.Note
	}
	p.render(w, r, http.StatusOK, "signin.html", map[string]any{"ClientName": clientName, "Choices": choices})
}

// SignInChoice is one provider button on the sign-in page.
type SignInChoice struct {
	ID    string // provider ID
	Label string
	URL   string
	Icon  template.HTML // from providerLooks
	Note  string        // from providerLooks
}

// Error renders the error page. Text is escaped by html/template.
func (p *Pages) Error(w http.ResponseWriter, r *http.Request, status int, title, message string) {
	p.render(w, r, status, "error.html", map[string]any{"Title": title, "Message": message})
}

// Static serves the embedded stylesheet.
func Static() http.Handler {
	sub, _ := fs.Sub(staticFS, "static")
	files := http.StripPrefix("/static/", http.FileServerFS(sub))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "public, max-age=3600")
		files.ServeHTTP(w, r)
	})
}
