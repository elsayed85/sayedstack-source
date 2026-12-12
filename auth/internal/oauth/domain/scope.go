// Package domain holds the authorization server's rules: clients, scopes,
// audiences, PKCE, authorization requests and refresh-token rotation.
// It has no HTTP, database or framework imports.
package domain

import (
	"slices"
	"strings"

	"github.com/elsayed85/sayedstack-auth/internal/scopes"
)

// Scope is one OAuth scope value.
type Scope string

// Scopes, named in package scopes (the wire contract).
const (
	ScopeQuestionsWrite Scope = scopes.QuestionsWrite
	ScopeVotesWrite     Scope = scopes.VotesWrite
	ScopeAccount        Scope = scopes.Account
	ScopeContentAdmin   Scope = scopes.ContentAdmin
	ScopeAskAdmin       Scope = scopes.AskAdmin
	// Internal scopes appear only in service-to-service tokens.
	ScopeUsersDelete Scope = scopes.UsersDelete
	ScopeUsersExport Scope = scopes.UsersExport
)

var clientScopes = []Scope{ScopeAccount, ScopeAskAdmin, ScopeContentAdmin, ScopeQuestionsWrite, ScopeVotesWrite}

// ClientScopes lists every scope a client may be configured with (for metadata).
func ClientScopes() ScopeSet { return newScopeSet(clientScopes) }

// IsClientScope reports whether s may be granted to a client.
func IsClientScope(s Scope) bool { return slices.Contains(clientScopes, s) }

// ScopeSet is a sorted set of scopes. The zero value is the empty set.
type ScopeSet struct {
	items []Scope
}

func newScopeSet(items []Scope) ScopeSet {
	out := slices.Clone(items)
	slices.Sort(out)
	return ScopeSet{items: slices.Compact(out)}
}

// ParseScopes parses a space-delimited scope string (RFC 6749 §3.3).
func ParseScopes(s string) ScopeSet {
	fields := strings.Fields(s)
	items := make([]Scope, 0, len(fields))
	for _, f := range fields {
		items = append(items, Scope(f))
	}
	return newScopeSet(items)
}

// ScopesOf builds a set from string values (for storage adapters).
func ScopesOf(values []string) ScopeSet { return ParseScopes(strings.Join(values, " ")) }

// Contains reports whether s is in the set.
func (s ScopeSet) Contains(x Scope) bool {
	_, found := slices.BinarySearch(s.items, x)
	return found
}

// Intersect returns the scopes present in both sets.
func (s ScopeSet) Intersect(o ScopeSet) ScopeSet {
	var out []Scope
	for _, x := range s.items {
		if o.Contains(x) {
			out = append(out, x)
		}
	}
	return ScopeSet{items: out}
}

// SubsetOf reports whether every scope in s is in o.
func (s ScopeSet) SubsetOf(o ScopeSet) bool {
	for _, x := range s.items {
		if !o.Contains(x) {
			return false
		}
	}
	return true
}

// IsEmpty reports whether the set has no scopes.
func (s ScopeSet) IsEmpty() bool { return len(s.items) == 0 }

// Strings returns the scopes as strings (for storage adapters).
func (s ScopeSet) Strings() []string {
	out := make([]string, len(s.items))
	for i, x := range s.items {
		out[i] = string(x)
	}
	return out
}

// String returns the space-delimited form used on the wire.
func (s ScopeSet) String() string { return strings.Join(s.Strings(), " ") }

// Role is the user's role, decided by Auth configuration (design §6.2).
type Role string

// Roles.
const (
	RoleAdmin  Role = "admin"
	RoleMember Role = "member"
)

var memberScopes = []Scope{ScopeQuestionsWrite, ScopeVotesWrite, ScopeAccount}

// RoleScopes returns the scopes a role may hold. Admins hold every member
// scope plus the admin scopes (content:admin, ask:admin).
func RoleScopes(r Role) ScopeSet {
	switch r {
	case RoleMember:
		return newScopeSet(memberScopes)
	case RoleAdmin:
		return newScopeSet(append(slices.Clone(memberScopes), ScopeContentAdmin, ScopeAskAdmin))
	default:
		return ScopeSet{}
	}
}

// GrantedScopes is what a token carries: requested ∩ client ∩ role. An empty
// request asks for everything the client may have. Scopes the user's role
// lacks are dropped rather than failing, and the token response reports the
// scopes actually granted (RFC 6749 §3.3).
func GrantedScopes(requested ScopeSet, c Client, role Role) ScopeSet {
	if requested.IsEmpty() {
		requested = c.Scopes
	}
	return requested.Intersect(c.Scopes).Intersect(RoleScopes(role))
}
