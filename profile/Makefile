.DEFAULT_GOAL := help

NPM ?= npm
PYTHON ?= python3
HOST ?= 127.0.0.1
PORT ?= 4321
PREVIEW_PORT ?= 4322

# Prefer the version pinned in .nvmrc when it is installed through nvm.
NVM_DIR ?= $(HOME)/.nvm
NODE_VERSION := $(shell tr -d '[:space:]' < .nvmrc)
NODE_BIN := $(NVM_DIR)/versions/node/v$(NODE_VERSION)/bin
ifneq ($(wildcard $(NODE_BIN)/node),)
export PATH := $(NODE_BIN):$(PATH)
endif

.PHONY: help install run dev preview build check test verify format format-check brand resume seo-check

help:
	@printf '%s\n' \
	  'make install       Install locked npm dependencies' \
	  'make run           Start the development server (alias for dev)' \
	  'make dev           Start the development server' \
	  'make preview       Build and preview the production site with search' \
	  'make build         Build the static site and search index' \
	  'make check         Run Astro and TypeScript checks' \
	  'make test          Run the automated tests' \
	  'make verify        Run checks, tests, formatting check, and build' \
	  'make format        Format the repository' \
	  'make format-check  Check formatting' \
	  'make brand         Regenerate theme CSS and article covers' \
	  'make resume        Regenerate the saved résumé PDF' \
	  'make seo-check     Build and check production SEO (requires a site URL)'

install:
	$(NPM) ci

run: dev

dev:
	$(NPM) run dev -- --host $(HOST) --port $(PORT)

preview: build
	$(NPM) run preview -- --host $(HOST) --port $(PREVIEW_PORT)

build:
	$(NPM) run build

check:
	$(NPM) run check

test:
	$(NPM) test

# Recipes keep these steps sequential even when make is called with -j.
verify:
	$(MAKE) check
	$(MAKE) test
	$(MAKE) format-check
	$(MAKE) build

format:
	$(NPM) run format

format-check:
	$(NPM) run format:check

brand:
	$(NPM) run brand

resume:
	$(PYTHON) scripts/generate-resume.py

seo-check: build
	$(NPM) run seo:check
