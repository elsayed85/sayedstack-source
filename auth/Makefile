.PHONY: test test-short lint generate run keygen build

test:          ## all tests, including PostgreSQL integration tests (needs Docker)
	go test -race ./...

test-short:    ## unit tests only
	go test -short ./...

GOLANGCI_LINT_VERSION := v2.15.0
GOVULNCHECK_VERSION   := v1.10.0

lint:          ## same checks and versions as CI
	go vet ./...
	go run github.com/golangci/golangci-lint/v2/cmd/golangci-lint@$(GOLANGCI_LINT_VERSION) run
	go run golang.org/x/vuln/cmd/govulncheck@$(GOVULNCHECK_VERSION) ./...

generate:      ## regenerate sqlc code from migrations/ and queries.sql files
	go tool sqlc generate

build:
	CGO_ENABLED=0 go build -trimpath -o bin/auth ./cmd/auth

run:           ## local server against compose.yml's PostgreSQL (see README)
	go run ./cmd/auth serve

keygen:        ## writes secrets/signing-key.pem
	mkdir -p secrets && go run ./cmd/auth keygen > secrets/signing-key.pem && chmod 600 secrets/signing-key.pem
