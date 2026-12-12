# ADR 0013: Sites render content on request from the APIs

Status: accepted (2026-12-06) · Supersedes ADR 0004 · Changes the rebuild parts of ADR 0010 and 0011

## Context
ADR 0004 kept the sites static: every public change in Content (or Ask) sent a debounced GitHub
`repository_dispatch`, and the site's deploy workflow rebuilt and redeployed the whole site. Before the first
deploy, Sayed rejected it:

- a create, update or delete should show on the next page load, not a few minutes later;
- rebuilding and redeploying the whole site for every change does not fit a platform where, later, other
  people write on it too: the build grows with every post and runs for every edit by anyone;
- every service that changes a site needs a GitHub token that can write to that site's repository.

The content already lives in the Content service's database, behind a public read API.

## Decision
- **Sites render API-backed pages on request.** The site (`profile`, Astro) runs as a server (Astro's Node
  adapter). Pages built from Content (posts, listings by kind, topic and series, feeds, sitemap entries) fetch
  from the Content API and render on every request. Pages that do not use the API stay prerendered at build time.
  The Ask site (`ask-web`) does the same with the Ask API.
- **No rebuild trigger.** Content and Ask send no `repository_dispatch`, keep no rebuild requests and hold no
  GitHub token. A change is visible on the next request.
- **Stored MDX is rendered, never evaluated.** The site parses each body with the real MDX parser, refuses ESM
  and any expression or attribute value that is not a literal (the ADR 0011 rules), reads literal values from
  the syntax tree, and renders the tree itself with an allowlist of components. It never compiles a stored body
  to JavaScript and runs it. Content's checker on save stays as the fast first check; the site's parser is the
  authority.
- **Caching cannot serve stale content.** Rendered bodies may be cached in memory keyed by post id and
  `revision`; every change gets a new revision, so a cached body is never out of date. Other API reads happen on
  each request. A shared cache (conditional requests, a short TTL, a CDN) is added only when measured load needs
  it, together with a purge on change.
- **Failure is contained.** If the API cannot be reached, API-backed pages answer `503` with a static error page
  and `Retry-After`; prerendered pages keep working.
- Interactive member features stay client-side islands calling the APIs.

## Alternatives
- **Keep rebuild on publish (ADR 0004)**: pages survive an API outage and no stored text is processed on the
  server, but changes take minutes, every change rebuilds everything, and services hold repository write tokens.
- **Static pages with on-demand regeneration of changed pages**: fast pages and quick updates, but Astro has no
  built-in incremental regeneration, so it needs a page store plus purge logic: more moving parts than
  rendering on request at this scale.
- **Fetch content in the browser**: no server to run, but crawlers and share previews see empty pages.

## Consequences
- The site becomes a long-running Node service instead of nginx serving files: health check, memory limit,
  logs and deploys through `stackctl` like the other services. Its threat model must cover rendering stored
  MDX.
- Blog pages share Content's availability: Content or its database down means blog pages show the error page.
- Content drops its `publishing` module (rebuild requests table, worker, GitHub dispatcher) and the
  `GITHUB_DISPATCH_TOKEN` secret. Ask is designed without one.
- The dashboard's publish feedback is "live now", not "rebuild requested".
- Project 5 changes from a build-time `sync-content` step to an API client used at request time; the real-parser
  check moves from the build to the renderer.
