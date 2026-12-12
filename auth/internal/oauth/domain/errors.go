package domain

// OAuth error codes (RFC 6749 §4.1.2.1 and §5.2, RFC 8707 §2).
const (
	ErrCodeInvalidRequest          = "invalid_request"
	ErrCodeInvalidClient           = "invalid_client"
	ErrCodeInvalidGrant            = "invalid_grant"
	ErrCodeUnsupportedGrantType    = "unsupported_grant_type"
	ErrCodeUnsupportedResponseType = "unsupported_response_type"
	ErrCodeInvalidScope            = "invalid_scope"
	ErrCodeInvalidTarget           = "invalid_target"
	ErrCodeAccessDenied            = "access_denied"
	ErrCodeServerError             = "server_error"
)

// OAuthError is a protocol error returned to the client.
type OAuthError struct {
	Code        string
	Description string
}

func (e *OAuthError) Error() string { return e.Code + ": " + e.Description }

// NewOAuthError builds an OAuthError.
func NewOAuthError(code, description string) *OAuthError {
	return &OAuthError{Code: code, Description: description}
}
