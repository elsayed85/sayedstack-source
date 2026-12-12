# ADR 0004: Rebuild the static site when content changes

Status: superseded by ADR 0013 (2026-12-06): sites render content on request

## Context
Posts move from Markdown files in git to the Content service. The site is static Astro served by nginx.

## Decision
Content sends a debounced GitHub `repository_dispatch` (`content-changed`) after publish, unpublish, accept and
answer. The site's deploy workflow runs a `sync-content` step that writes published content into a gitignored
folder before `astro build`. Interactive member features are client-side islands calling the API.

## Alternatives
- Server-side rendering: a new runtime to operate and secure.
- Client-side fetching of posts: poor SEO and slower first paint.

## Consequences
- Pages stay static and fast; the existing MDX toolkit keeps working.
- Publishing takes a few minutes to go live.
- A GitHub token with permission to dispatch to `profile` is stored as a Content secret.
