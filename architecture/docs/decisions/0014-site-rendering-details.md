# ADR 0014: How the site renders content on request

Status: accepted (2026-12-06) · Details ADR 0013 for Project 5

## Context
ADR 0013 made the site render API-backed pages on each request. Building it (Project 5) left a few choices
the design did not settle, and two places where the design assumed something the Content API does not offer:

- Content's public post responses have no `revision` (only admin responses do), so the body cache cannot be
  keyed by `revision` as ADR 0013 says.
- Search used Pagefind, which indexes HTML files at build time; request-rendered posts are never built.
- The site's server reaching Content through `api.sayedstack.com` would share one per-IP rate limit
  (`api-ratelimit@file`, 10 requests per second) for every reader, and pay TLS and a hairpin through Traefik.

## Decision
- **Body cache key is the post id plus a SHA-256 of the body.** Any change to the body changes the key, so a
  cached body is never stale, and changes to other fields never evict it. Bounded in-memory LRU (by bytes).
  The guarantee in ADR 0013 holds; only the key changes.
- **Rendering uses the parser Astro's MDX uses (satteri).** The tree is validated, literal values are read with
  a strict literal parser (the ADR 0011 grammar), and the tree is rendered by the site's own components.
  Nothing from a body is compiled or evaluated.
- **The site calls Content over the internal Docker network** (`http://content:8000/content/v1` on
  `sayedstack_edge`), configured by `CONTENT_API_URL`. The public URL is the fallback for local use.
  Timeouts are short (2.5 s) so an outage becomes a fast `503`, not hanging requests.
- **Search**: Pagefind keeps indexing prerendered pages; posts come from a request-rendered JSON summary
  index (`/search/posts.json?lang=`) that the header search merges with Pagefind's results.
- **Routes**: `/blog/{articles|notes|snippets|talks|links}/`, `/blog/topics/`, `/blog/topics/{slug}/`,
  `/blog/series/`, `/blog/series/{slug}/`, `/blog/{post-slug}/`, each with locale prefixes. Those listing
  names are therefore reserved post slugs. Post sitemap entries are served at `/sitemap-posts.xml`, listed in
  the build's sitemap index.
- **HTTP**: the Node server sets the page security headers that nginx set before (CSP base/frame rules,
  COOP, Permissions-Policy); Traefik keeps `security-headers@file` and adds response compression.
  `/_astro/*` is cached immutably; request-rendered HTML is `Cache-Control: no-cache`.

## Alternatives
- **Ask Content to add `revision` to public responses**: works, but a body hash needs no API change and also
  survives edits that do not touch the body.
- **Build a Pagefind index for posts at runtime**: full-text search, but it needs index rebuilds on change,
  which is the purge problem ADR 0013 avoided.
- **Public API URL from the server**: one fewer config value, but every reader shares one rate-limit bucket.

## Consequences
- Content should refuse the reserved listing names as post slugs (follow-up in Content).
- Post search matches titles, descriptions, tags and topics, not full text.
- The site depends on the Content container's service name on the shared network.
