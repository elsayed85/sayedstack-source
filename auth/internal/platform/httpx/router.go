package httpx

import (
	"net/http"
	"strings"
)

// Router is what a handler group registers its routes on. *http.ServeMux
// is one; CrossOriginRouter is another.
type Router interface {
	Handle(pattern string, handler http.Handler)
}

// CrossOriginRouter registers routes on mux wrapped in cors, plus one
// OPTIONS route per path for preflight requests. Handler groups that browser
// apps call cross-origin register through it, so the CORS policy follows the
// routes instead of a separate path list.
func CrossOriginRouter(mux *http.ServeMux, cors Middleware) Router {
	return &crossOriginRouter{mux: mux, cors: cors, preflight: map[string]bool{}}
}

type crossOriginRouter struct {
	mux       *http.ServeMux
	cors      Middleware
	preflight map[string]bool
}

func (c *crossOriginRouter) Handle(pattern string, handler http.Handler) {
	c.mux.Handle(pattern, c.cors(handler))
	path := pattern
	if _, p, ok := strings.Cut(pattern, " "); ok {
		path = p
	}
	if !c.preflight[path] {
		c.preflight[path] = true
		c.mux.Handle(http.MethodOptions+" "+path, c.cors(http.NotFoundHandler()))
	}
}
