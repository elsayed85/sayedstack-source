package app_test

import (
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

const modulePath = "github.com/elsayed85/sayedstack-auth/internal/"

// Modules talk to each other only through ports wired in internal/app, and a
// domain package imports no I/O. This keeps each module replaceable.
func TestArchitecture_ModuleBoundaries(t *testing.T) {
	// A module is any internal/ directory with a domain package, so a new
	// module is checked without editing this test.
	var modules []string
	entries, err := os.ReadDir("..")
	require.NoError(t, err)
	for _, e := range entries {
		if fi, err := os.Stat(filepath.Join("..", e.Name(), "domain")); err == nil && fi.IsDir() {
			modules = append(modules, e.Name())
		}
	}
	require.Subset(t, modules, []string{"identity", "oauth", "account"})
	ioPackages := []string{"net/http", "database/sql", "github.com/jackc/pgx", "os"}
	for _, mod := range modules {
		root := filepath.Join("..", mod)
		err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") {
				return err
			}
			f, err := parser.ParseFile(token.NewFileSet(), path, nil, parser.ImportsOnly)
			if err != nil {
				return err
			}
			isDomain := strings.Contains(filepath.ToSlash(path), "/domain/") && !strings.HasSuffix(path, "_test.go")
			for _, imp := range f.Imports {
				p, _ := strconv.Unquote(imp.Path.Value)
				for _, other := range modules {
					if other != mod && strings.HasPrefix(p, modulePath+other+"/") {
						t.Errorf("%s imports module %s (%s); add a port and a bridge in internal/app", path, other, p)
					}
				}
				if isDomain {
					for _, io := range ioPackages {
						if p == io || strings.HasPrefix(p, io+"/") {
							t.Errorf("domain file %s imports I/O package %s", path, p)
						}
					}
				}
			}
			return nil
		})
		require.NoError(t, err)
	}
}
