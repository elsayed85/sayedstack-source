# Threat model

Scope: the Content API v1 at `api.sayedstack.com/content/*`. Public endpoints serve published posts, topics and
series to anyone. Admin endpoints write posts and upload media for a token holding `content:admin`. The site
renders the public API on each request (ADR 0013). Content stores no passwords and no tokens of its users.

## Assets

| Asset | Where | Impact if lost |
| --- | --- | --- |
| Drafts | PostgreSQL | Unpublished writing becomes public early |
| Published content integrity | PostgreSQL, rendered by the site on each request | Defacement, or links and scripts planted in the site |
| R2 API token | `.env` on the VPS | Replace or delete media files in the bucket |
| Media bucket | Cloudflare R2, served at `media.sayedstack.com` | Images replaced on every page that uses them |
| Uploader and author IDs | PostgreSQL | Auth `sub` values and display names (already public on posts) |

## Trust boundaries

- **Internet ↔ Content:** Traefik terminates TLS, adds security headers, rate-limits, and caps bodies at 1 MiB
  (6 MiB on the upload route). Content trusts no forwarded headers (`proxy_headers=False`).
- **Content ↔ Auth:** Content fetches `jwks.json` from the configured issuer only and verifies every token
  itself. Auth is never called per request.
- **Content ↔ R2:** outbound HTTPS with the R2 token.
- **Content → site:** post bodies are MDX, which the site's server renders for readers. MDX is a language
  that can carry code; Content keeps bodies to data (below), and the site renders the parsed tree without ever
  evaluating it (ADR 0013).
- **R2 → readers:** media is served from its own origin, with no cookies and no API tokens.

## Threats and mitigations

### Forged or misused access tokens

- Only ES256 tokens with `typ: at+jwt` and a known `kid` are accepted. HS256, `none` and other algorithms are
  refused before any key is chosen.
- `iss` must be Auth, `aud` must include `https://api.sayedstack.com`, `exp` is checked with 5 s leeway, and
  `sub` must be a UUID.
- Admin routes need `content:admin`. Auth grants it only to the dashboard client and only to admins.
- A router-level dependency guards every admin route, so a new route cannot forget the check.
- `tests/api/test_route_security.py` tries every admin route with no token (401), a member token (403) and a
  token for another audience (401). A route that is in neither the public list nor under `/admin/` fails the
  test.

### Auth unavailable or rotating keys

- Keys are cached for 5 minutes.
- An unknown `kid` refetches the key set at most once a minute, so a flood of made-up `kid`s cannot hammer
  Auth.
- Cached keys keep working while Auth is down. If no key can be had, admin calls answer 503
  `auth-unavailable`, not 401, so clients do not sign the user out.

### Drafts leaking

- Every public query filters `status = 'published'` in SQL. Tests check that drafts are missing from lists,
  by slug and from series navigation; related posts use the same filter.
- v1 has no draft preview links. Admin listings sit behind the admin scope.

### A post running code on the site's server

Compiled MDX runs `import`/`export` statements and every `{...}` expression as JavaScript. The site's server
renders bodies on request, so a body that ran would run there. The site parses bodies and renders the tree
without evaluating it, refusing anything that is not data (ADR 0013); that parser is the authority. As the
first line, on every save Content refuses:

- `import` and `export` lines (the site injects component imports itself);
- expressions that are not data. Strings, numbers, booleans, null, arrays, objects, comments and
  `String.raw` templates (for LaTeX) are allowed; calls, variables, spreads and `${}` are not;
- components outside the site's allowlist (`MDX_COMPONENTS`).

Code blocks and inline code are skipped, so the checker has to agree with MDX on where code is. It reads fences
inside lists and block quotes, needs a same-length closer for inline code, and resolves ambiguous cases by
checking more, never less.

The first version had bypasses, found in the whole-branch review: a longer backtick run "closed" inline code,
and an indented fence hid what followed. The fixed version was fuzzed against the site's own MDX compiler (840
variants); no accepted input ran code. It also passes the site's real posts.

Remaining risk: Content's checker approximates the MDX parser. The site build is the authoritative second
layer: it must refuse ESM and non-literal expressions with the real parser (architecture/projects/05-site.md).
The site's components must also treat their props as data, for example never pass a prop into `set:html`
unescaped.

### Script in readers' browsers

- Lowercase HTML tags must be on a short formatting allowlist: `base`, `form`, `object`, `meta` and the
  like are refused, as are `<script>`, `<style>` and `<iframe>`.
- Event-handler attributes (`onerror=...`) are refused. Tag attributes are parsed, so a `>` inside a quoted
  value does not end the tag early.
- `javascript:` and `vbscript:` URLs are refused wherever they appear: links, reference definitions,
  attribute values, and strings inside props. They are checked after decoding entities, Markdown and
  JavaScript escapes, and the whitespace browsers ignore.
- Image URLs in covers and social images must be under `media.sayedstack.com` or root-relative.
- Remaining risk: the site's own Content-Security-Policy is the second layer and lives in the profile
  repository.

### Malicious uploads

- **Type:** decided from the bytes, never from the file name or the client's `Content-Type`. PNG, JPEG and
  WebP are fully decoded, so a damaged or disguised file is refused. Anything else answers 415.
- **Decompression bombs:** images over 16 million pixels are refused before decoding. Decoding runs in a
  worker thread, inside a container limited to 256 MB.
- **SVG:** parsed with defusedxml, which blocks DOCTYPE, entities and external references (no XXE, no billion
  laughs). An element allowlist refuses `<script>`, `<foreignObject>`, `<style>`, `<image>` and `<a>`. Event
  attributes, links outside the file and `url()` pointing outside the file are refused too. So are
  processing instructions such as `<?xml-stylesheet?>`, checked on the raw bytes because the parser drops
  them, and `xml:base` and backslashes (CSS escapes) in attribute values.
- **Size and order:** Traefik stops bodies over 6 MiB. Content checks the token first and reads the body
  afterwards, itself, not through a FastAPI form parameter (FastAPI parses forms before it runs
  dependencies). It refuses a declared length above the limit, counts bytes while reading so a missing or
  false length does not help, and keeps at most 5 MiB + 1 byte of the file.
- **Names:** files are stored under their SHA-256 (`ab/abcd….png`), so names cannot collide or traverse
  paths. The original file name is kept for display only, cleaned of path parts and control characters.
- **Serving:** files come from a separate origin with `immutable` caching, never from the API's origin. In
  development, `/_media` adds `nosniff` and a sandboxing CSP.

### Stolen R2 token

The token is scoped to one bucket with Object Read & Write, and it lives only in the server's `.env` (mode
0600, set with `stackctl secret set`). A thief could replace or delete images. Because each object's name is its
SHA-256, tampering can be detected by re-hashing objects against the `media` table. Recovery: revoke the token
in Cloudflare, set a new one and redeploy.

### Lost updates and inconsistent writes

- Every post write carries the `revision` it was based on. A stale write answers 409 instead of overwriting.
- Unique constraints (slug per language, translation key, series position) answer 409 with a code.
- Each use case runs in one transaction; a failed request leaves nothing half-written.

### Injection

SQLAlchemy Core with bound parameters everywhere; no raw SQL is built from input. JSON
input is validated by Pydantic with unknown fields refused, then by the domain rules.

### Denial of service

- Traefik rate limits and body limits.
- Page size of at most 100. Bodies of at most 200 000 characters, checked in one linear pass.
- Database pool of 5 (+2). Container limits of 0.25 CPU and 256 MB.

### Leaks through logs

- One JSON access line per request, with the path but not the query string.
- No bodies and no tokens are logged. The token's `sub` is bound to log lines for audit.

### Dependency and supply chain

- `uv.lock` is installed frozen. CI runs `pip-audit` on the runtime dependencies, and the uv and pip-audit
  versions are pinned.
- The base image `python:3.14-slim` is pinned by tag, not by digest: rebuilds pick up its security updates,
  at the cost of reproducibility.

## Out of scope for v1

- Several authors (the `PostPolicy` seam exists; v1 allows `content:admin` only).
- Scheduled publishing, draft preview links, deleting media, malware scanning of uploads.
- Per-user rate limits inside Content (Traefik's limit is per IP).
