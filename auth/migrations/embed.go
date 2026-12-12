// Package migrations embeds the versioned SQL migrations so the same image
// that serves traffic can migrate its own database (`auth migrate up`).
package migrations

import "embed"

// FS holds every migration file.
//
//go:embed *.sql
var FS embed.FS
