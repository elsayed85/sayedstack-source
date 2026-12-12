// Package scopes names the OAuth scopes Auth puts in tokens. They are part of
// the wire contract that every service checks, so they are defined once here,
// with no dependencies, and every module refers to these names.
package scopes

// Scopes from system design §6.2.
const (
	QuestionsWrite = "questions:write"
	VotesWrite     = "votes:write"
	Account        = "account"
	ContentAdmin   = "content:admin"
	AskAdmin       = "ask:admin" // the dashboard's Ask inbox (ADR 0010)

	// Internal scopes appear only in service-to-service tokens.
	UsersDelete = "users:delete"
	UsersExport = "users:export"
)
