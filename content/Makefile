.PHONY: install test test-unit lint format typecheck openapi check db run migrate image

install:      ## dependencies, including dev tools
	uv sync --frozen

test:         ## everything, including PostgreSQL integration tests (needs Docker)
	uv run pytest

test-unit:    ## tests that need no Docker
	uv run pytest -m "not integration"

lint:         ## ruff, formatting, import rules
	uv run ruff check .
	uv run ruff format --check .
	uv run lint-imports

format:
	uv run ruff check --fix .
	uv run ruff format .

typecheck:
	uv run mypy

openapi:      ## regenerate the checked-in OpenAPI document
	uv run content openapi > openapi.json

check: lint typecheck test   ## what CI runs (plus the dependency audit and image build)

db:           ## development PostgreSQL on 127.0.0.1:5434
	docker compose up -d --wait db

run:          ## local server on 127.0.0.1:8000 with .env.development (run `make db migrate` first)
	uv run --env-file .env.development content serve

migrate:
	uv run --env-file .env.development content migrate

image:        ## the production image, locally
	docker build --tag sayedstack-content:local .
