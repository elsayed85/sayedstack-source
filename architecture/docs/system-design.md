# SayedStack platform: system design (v1)

Status: approved 2026-12-05, revised 2026-12-06 (ADR 0010: Ask is its own service and site; ADR 0011: rich
content model; ADR 0013: sites render content on request; ADR 0014: site rendering details; ADR 0019: Ask is
the one door to Sayed, with threads, private conversations, work and questions on posts) · Owner: Sayed

## 1. Intent

sayedstack.com is Sayed's portfolio and blog. It runs today as a static Astro site on one VPS. This design turns
it into a small platform that:

1. lets Sayed write and publish posts from a dashboard instead of committing Markdown files,
2. gives everyone one way to reach Sayed: **Ask Sayed** at `ask.sayedstack.com`, for public questions,
   private conversations, work (recruiters and freelance clients) and questions about a post, which replace
   comments on the blog (ADR 0019), and
3. is itself proof of his backend experience: a clean, documented microservice system he can write about
   and show people.

It must grow later: more features, more backends, more frontends (other websites), MCP servers and AI agents,
without rewriting what v1 builds.

## 2. Goals, non-goals, anti-goals

**Goals (v1)**

- Three backend services built to production standard: **Auth** (Go), **Content** (Python) and **Ask**
  (Python).
- Traefik, already running on the VPS, acts as the API gateway.
- A **dashboard** where Sayed writes, publishes and manages posts and answers questions.
- The public site renders its blog (articles, notes, snippets, talks, links; topics and series) from Content.
- **Ask** (`ask.sayedstack.com`): anyone asks a public question or opens a private conversation, without an
  account, generally, about a blog post, or about working with Sayed; members signed in with GitHub also like
  answers, see their threads and get an answered alert (ADR 0019).
- Auth is an OAuth 2.1 authorization server from day one, so MCP servers, agents and future sites reuse it
  without redesign.

**Non-goals (v1)**: listed in full in §15. Headlines: no email, no Google sign-in, no comments (post questions replace them), no bookmarks
or progress tracking, no badges, no event bus, no AI features, no Kubernetes.

**Anti-goals** (would make v1 a failure even if it works)

- Going wide: more services or features than can be finished properly in about 4 weeks.
- Hidden coupling: services sharing a database, or a frontend reaching around the gateway.
- Authorization decided by the frontend or by an AI model instead of by the service that owns the data.
- Losing posts: once posts move from git to a database, there must be tested backups.
- Invented users, numbers or impact in public copy.

## 3. Constraints

- **One Contabo VPS**, managed by `infra/` (Ansible, Docker Compose, Traefik with wildcard TLS via Cloudflare,
  shared PostgreSQL with one database and user per app, Redis, Grafana Cloud, Telegram alerts).
- **Infra rules** (`infra/docs/deploy-an-app.md`): only Traefik publishes ports; web containers join
  `sayedstack_edge`; data access via `sayedstack_data`; one database per app; secrets in the server-side `.env`;
  images built in GitHub Actions and pulled by the VPS; public dependency-light health URL.
- **No email provider yet.** Nothing in v1 may depend on sending email.
- **No database backups yet** (`infra/docs/runbook.md`). Must exist before posts live in a database.
- **GDPR**: EU-hosted public accounts need a privacy notice, data export and account deletion.
- **Time**: each project is time-boxed; scope is cut before deadlines move.
- **Polyrepo**: each service and frontend is its own repository, registered with `infra/stackctl`.

## 4. Approaches considered

**Gateway.** Picked by Sayed: **A**.

| | Approach | Trade-off |
|---|---|---|
| **A** ✔ | Traefik is the gateway (routing, TLS, rate limits, size limits, security headers). Each service verifies tokens itself against Auth's public keys. | Nothing new to run; no extra network hop; no single point that must understand every token. Public URLs stay stable if a dedicated gateway is added later. |
| B | A custom gateway service verifies tokens once and forwards identity headers. | Textbook, but one more service to build and operate, and a single point of failure on one VPS. |
| C | One backend API (modular monolith), split later. | Least work, but does not show the microservice experience the platform exists to show. |

**Auth: build or buy.** Picked: **build a small, standards-shaped authorization server in Go**. Zitadel, Ory
Hydra and Keycloak are mature and certified, and "don't roll your own auth" is the default senior answer. This
platform exists to show the work, so v1 builds its own, but keeps the risk small: no passwords stored (GitHub
sign-in only), short-lived tokens, standard endpoints, and a published threat model. If the scope ever grows to
passwords, MFA or enterprise SSO, revisit and consider swapping in a certified server; clients will not notice,
because they only depend on standard OAuth endpoints. Recorded in ADR 0002.

**Publishing.** Picked: **render on request**. The Content service is the source of truth; the site renders
API-backed pages on each request, so a create, update or delete shows on the next page load and nothing is
rebuilt per change. Stored MDX is parsed and rendered from its syntax tree, never evaluated. Rejected: rebuild
on publish (minutes of delay, a full rebuild per change, repository write tokens in services; the first choice,
ADR 0004) and client-side fetching of posts (bad for SEO). Recorded in ADR 0013.

## 5. System overview

The diagram shows the first two services; Ask (§8.3) sits beside Content with its own database (`app_ask`) and
the same JWKS verification.

```text
                         ┌──────────────────────────── VPS (Docker) ────────────────────────────┐
 Browser ──HTTPS──► Cloudflare DNS ──► Traefik (gateway: TLS, routing, rate limit, headers)       │
                         │                 │                │                  │                  │
                         │     sayedstack.com, dashboard., ask.                │                  │
                         │     (site servers, Astro SSR; SPA, nginx)           │                  │
                         │                                    auth.sayedstack.com   api.sayedstack.com
                         │                                    ┌──────────────┐     ┌──────────────────┐
                         │                                    │ Auth (Go)    │     │ Content (Python) │
                         │                                    │ OAuth 2.1 AS │◄─JWKS─ verifies JWTs │
                         │                                    └──────┬───────┘     └───┬──────────┬───┘
                         │                                   app_auth DB      app_content DB    media (R2)
                         └──────────────────────────────── PostgreSQL (one DB per service) ─────────────┘

 GitHub ◄── OAuth sign-in ── Auth          Site ── GET /content/v1/... on each request ──► Content
```

| Host | Serves | Owner repo |
|---|---|---|
| `sayedstack.com` | Public site (Astro, renders on request) | `profile` |
| `dashboard.sayedstack.com` | Admin dashboard (static SPA) | `dashboard` |
| `auth.sayedstack.com` | Authorization server, sign-in pages | `auth` |
| `ask.sayedstack.com` | Ask site (renders on request + client-side islands) | `ask-web` |
| `api.sayedstack.com` | Public API; path prefixes routed to services (`docs/routing.md`) | `content` (`/content/*`), `ask` (`/ask/*`), ADR 0012 |
| `media.sayedstack.com` | Public media files (Cloudflare R2 bucket) | `content` writes, R2 serves |

## 6. Identity and access

### 6.1 Auth is an OAuth 2.1 authorization server

From v1, Auth implements the pieces every later client needs:

- **Authorization code + PKCE (S256)** for browser apps (site, dashboard). No implicit flow, no passwords.
- **Metadata** at `/.well-known/oauth-authorization-server` (RFC 8414) and **JWKS** at `/jwks.json`.
- **Resource indicators** (`resource` parameter, RFC 8707): each token is issued for one audience.
  v1 has one resource, `https://api.sayedstack.com`.
- **Token revocation** (`/revoke`) and **logout**.

**Why this matters later (MCP, agents, other sites):**

| Later need | What gets added | What does not change |
|---|---|---|
| An MCP server (`mcp.sayedstack.com`) | Register it as a new resource/audience; the MCP server serves Protected Resource Metadata (RFC 9728) pointing to Auth. Auth adds Client ID Metadata Documents (recommended by the MCP 2025-11-25 spec) and a consent screen for third-party clients. Dynamic client registration only if needed. | Token format, keys, sign-in, existing clients |
| An AI agent or backend job | A confidential client using the client-credentials grant, with narrow scopes | Same verification path in every service |
| Another website | A new registered public client with its own redirect URIs | Accounts are shared across sites |
| Google or email sign-in | A new identity-provider adapter behind the same login page | Tokens, users table keyed by internal ID |

### 6.2 Users, roles, scopes

- A **user** has an internal ID (UUIDv7), linked identity-provider accounts (GitHub in v1: provider, stable
  subject ID, login, name, avatar), role, timestamps. The internal ID is the token `sub`; services never key
  data by a provider login (ADR 0009).
- **Roles**: `admin` (Sayed; decided by GitHub user IDs in Auth config) and `member` (everyone else).
- **Scopes** (granted from role):
  - member: `questions:write`, `votes:write`, `account`
  - admin: all member scopes plus `content:admin` (posts) and `ask:admin` (Ask inbox, ADR 0010)
  - internal: `users:delete`, `users:export` (service-to-service only)
- **Per-client scope limits**: each registered client lists the scopes it may receive; a token gets
  *role scopes ∩ client scopes*. The `ask` client (Ask site) and `web` client (public site) never receive admin
  scopes, so Sayed acts as an ordinary member there; only the `dashboard` client can carry `content:admin` and
  `ask:admin`.
- Services authorize by **scope** for actions and by **sub** for ownership. Role is informational.

### 6.3 Tokens and sessions

- **Access token**: JWT signed with ES256, `kid` in header, 10-minute lifetime. Claims: `iss`, `sub`, `aud`,
  `client_id`, `scope`, `role`, `name`, `login`, `picture`, `iat`, `exp`, `jti`.
- **Audiences**: first-party clients (`web`, `dashboard`) receive tokens with
  `aud = ["https://api.sayedstack.com", "https://auth.sayedstack.com"]`, so one token works for the API and for
  Auth's own account endpoints. Later third-party clients (MCP, agents) get exactly one audience, chosen by the
  `resource` parameter. Every service checks that its own audience is present.
- **Refresh token**: opaque, stored hashed, rotated on every use, 30-day lifetime. Reuse detection revokes the
  whole token family, **except** within a 30-second grace window after rotation, where presenting the
  just-rotated token returns the same successor (this absorbs two tabs or a prefetch racing a page load).
  For browser clients it lives in an `HttpOnly; Secure; SameSite=Lax` cookie scoped to `auth.sayedstack.com`,
  **named per client** (for example `rt_web`, `rt_dashboard`). All hosts are same-site, so
  `fetch(..., {credentials: 'include'})` works with a strict CORS allowlist.
- **Access tokens live in memory** in the browser, never in `localStorage`. The public site is multi-page, so
  each page load performs one silent refresh; clients serialise refreshes across tabs with the Web Locks API.
- **Auth session**: an `HttpOnly` cookie on `auth.sayedstack.com` so a second app signs in without another
  GitHub round trip.
- **Keys**: one active signing key plus the previous one in JWKS; rotation procedure documented in the auth repo.
- **Details** (ADR 0009): code 60 s; refresh token 30 days sliding with a 90-day family cap; Auth session 30 days;
  production cookie names use the `__Host-` prefix (`__Host-rt_<client>`, `__Host-auth_session`); `/token`,
  `/revoke` and `/logout` require an allowlisted `Origin`.

### 6.4 Service-to-service calls

For calls between services (v1: Auth → Content when an account is deleted), the caller presents a short-lived
JWT minted by Auth with audience `https://api.sayedstack.com/internal` and scope `users:delete` or
`users:export`. The receiver
verifies it exactly like a user token. Internal routes are reachable only on the Docker network, never through
Traefik.

## 7. What people can do

### 7.1 Readers (main site, no sign-in)

- Read posts of every kind (articles, notes, snippets, talks, links), browse by topic, tag and series, follow
  a series in order, see reading time and related posts, search (Pagefind).
- Read a post's answered public questions under it, and ask about the post in an inline box (anonymous,
  public or private), which hands over to Ask (ADR 0019).
- Follow a link to Ask, including "Work with me" from the Recruiter view and the footer.

### 7.2 Ask visitors and members (`ask.sayedstack.com`, ADR 0010, 0019)

Ask holds **threads**. A thread is a **question** (public: one question, one answer, likes, follow-ups) or a
**conversation** (private: any number of messages from both sides, asynchronous). A **work** conversation is
a conversation about hiring or freelance work, with optional name, company, link and a way to reach the asker.
Any thread may be **about a post** on the blog.

Without an account:

1. **Ask a public question** (body, optional title and topic, Markdown); it appears on the wall and, when it is
   about a post, under that post once Sayed answers it.
2. **Start a private conversation** (optional nickname) or a **work conversation**; only the asker and Sayed
   ever see it.
3. **Come back to it** through a secret return link shown once after asking (the key travels in the URL
   fragment). It is the only key to an anonymous thread; losing it loses access, unless a work asker left a
   way to reach them.
4. **Read** answered public questions by topic or post, sorted by newest or most liked; share them; ask a
   **follow-up** from an answer (a new question linked to it).
5. **Delete** their thread at any time.

Signed in with GitHub (through Auth's `ask` client), additionally:

6. **Like** answered public questions (one like per member, can be undone).
7. **My threads**: every thread started while signed in, with its status; edit or withdraw a pending question;
   claim anonymous threads they hold the return key for.
8. **Answered alert**: a dot when Sayed answered or replied since they last looked.
9. **Public name**: optionally show their GitHub name and avatar on a public question (anonymous askers show
   as "Anonymous"; free-text names are never shown publicly).
10. **Account**: export and delete through Auth; deletion removes their threads and likes everywhere.

Limits (ADR 0019): honeypot; length limits; per-IP limits on new threads and messages; at most 3 pending
questions per member and 5 per IP for anonymous askers; at most 5 asker messages in a row in a conversation;
gateway rate limits.

### 7.3 Admin (Sayed), in the dashboard

- Posts: create, edit (MDX source), set kind, language, translation key, topics, tags, series and position,
  cover; save draft, publish, unpublish. Manage topics and series, and reorder a series' posts in one call
  (ADR 0017).
- Preview while writing: the draft rendered by the site itself at `/preview/{id}`, framed by the dashboard
  and refreshed in place as it changes (ADR 0018).
- Media: upload images (covers and inline), copy their URL.
- Ask inbox (added by the Ask project, ADR 0016, 0019): tabs Work, Conversations, Questions with waiting
  counts; filters by status, by post and general; search; a keyboard-driven split view. Accept (a public
  question becomes visible), decline, answer or reply (Markdown), edit an answer, close a conversation, mark as
  spam, delete any thread with confirmation (ADR 0020), assign a topic, move a thread to another post or
  detach it.
- A Telegram message tells Sayed that something new is waiting (never its text).
- Later modules (ADR 0016): users, then analytics, each with its own ADR.

### 7.4 Thread lifecycles (Ask, ADR 0019)

```text
question:      pending ──accept──► open ──answer──► answered
                  ├──answer──► answered        └──decline──► declined
                  └──decline──► declined
conversation:  awaiting_owner ◄──asker writes── awaiting_asker
                  └──owner replies──►┘          either ──close (owner)──► closed (asker writing reopens it)
any thread:    delete (asker or owner, any status; "withdraw" is this delete, not a state) ·
               spam (owner: delete + block the IP hash it was created from for 7 days)
```

Questions are public and conversations private; visibility never changes silently. Only questions that are
*open* or *answered* are shown to others (under a post: *answered* only); a conversation is only ever seen by
its asker and Sayed. Answering or editing a public answer shows on the Ask site and under the post on the next
request.

## 8. Services

### 8.1 Auth (`auth/`, Go)

- **Owns**: users, GitHub identities, auth sessions, refresh-token families, registered clients (config file
  in v1), signing keys.
- **Public endpoints**: `/.well-known/oauth-authorization-server`, `/jwks.json`, `/authorize`, `/token`,
  `/revoke`, `/logout`, `/callback/github`, `/v1/me` (GET), `/v1/me/export` (GET), `/v1/me` (DELETE), `/health`.
  The `/v1/me*` endpoints require a bearer token with Auth's audience and the `account` scope.
- **Pages**: a minimal sign-in page with the GitHub button; an error page. Styled to match the site.
- **On account deletion**: delete locally, then call each registered *deletion hook* (v1: Ask). Retry with
  backoff until every hook confirms; record pending hooks in a table so a crash does not lose them.

### 8.2 Content (`content/`, Python)

- **Owns**: posts (all kinds), topics, series, media metadata (ADR 0011).
- **Modules**: `posts` (incl. topics and series), `media`.
- **Paths** live under `api.sayedstack.com/content/v1` (ADR 0012); below, paths are relative to it.
- **Public**: `GET /posts` (filters: kind, lang, topic, tag, series), `GET /posts/{lang}/{slug}` (with
  related posts, series navigation and the post's published translations as `{id, lang, slug}`),
  `GET /posts/by-id/{id}` (a published post's summary without body, plus `translations` with ids; Ask checks
  post references with it and the site resolves `/blog/p/{id}`, ADR 0019), `GET /topics`, `GET /series`, `GET /series/{lang}/{slug}`.
- **Reserved post slugs**: `articles`, `notes`, `snippets`, `talks`, `links`, `topics`, `series` are the site's
  listing routes under `/blog/`, so Content refuses them as post slugs (ADR 0014).
- **Admin** (`content:admin`): `/admin/posts` CRUD + `publish`/`unpublish`, `/admin/topics` and
  `/admin/series` CRUD, `/admin/media` upload and list.
- **Authors**: every post stores `author_sub` and a display snapshot; one authorization policy decides who may
  change what, so more authors later is a scope and a rule (ADR 0011).
- **No member data in v1**, so no deletion or export hook.
- **No rebuild trigger**: the site reads the public API on each request (ADR 0013).
- **Media**: stored in Cloudflare R2 behind a storage interface, served from `media.sayedstack.com`.

### 8.3 Ask (`ask/`, Python)

- **Owns** (ADR 0019): threads (kind, visibility, status, optional post reference with a snapshot, optional
  work details, follow-up link), messages, Ask topics, likes, anonymous return keys (stored hashed), the
  answered-alert state, short-lived IP hashes and blocks.
- **Modules**: `threads` (threads, messages, return keys, post references, limits), `topics`, `likes`,
  `privacy` (deletion, export, retention), `notify` (Telegram).
- **Paths** live under `api.sayedstack.com/ask/v1` (ADR 0012).
- **Public**: answered and open public questions (by topic, by post ids, newest or most liked), one question
  with its follow-ups, topics; create a thread anonymously; read and write one's own thread with its return
  key (`X-Ask-Key` header).
- **Member** (token with scope): create threads, My threads, edit or withdraw a pending question, write in a
  conversation, delete, claim with a return key, like/unlike, mark replies seen.
- **Admin** (`ask:admin`): inbox with counts, filters and search; accept, decline, answer, edit answer, reply,
  close, spam, delete any thread without blocking its sender (ADR 0020), assign topic, set or clear a
  thread's post; topic CRUD.
- **Calls out**: Content's `GET /content/v1/posts/by-id/{id}` over the Docker network to check post references;
  Telegram's Bot API (best effort).
- **Internal** (Docker network only): `POST /internal/v1/user-deletions`, `GET /internal/v1/users/{sub}/export`,
  the hooks Auth calls (§6.4).

## 9. Frontends

### 9.1 Dashboard (`dashboard/`, TypeScript + React)

Static single-page app served by nginx: the platform's admin console (ADR 0016). A shell (sign-in and session,
layout, navigation, permission gating, errors, design system) hosts self-contained domain modules: `content`
in v1, then `ask`, `users` and `analytics`. Each module has its own routes, a client generated from its
service's OpenAPI document and the scopes it needs; modules never import each other. Signs in through Auth
(PKCE); a module shows only when the token carries its scope (`content:admin`, later `ask:admin`), and a token
with none of them sees a "not authorized" screen. Its own plain admin design on Mantine, not the site's style.
Talks only to `api.sayedstack.com` and `auth.sayedstack.com`.

### 9.2 Site (`profile/`, Astro)

- Runs as an Astro server (Node adapter). Post pages, listings, feeds and the sitemap fetch from the Content API
  on each request; pages that do not use the API stay prerendered (ADR 0013).
- Post bodies are parsed with the MDX parser and rendered from the syntax tree with an allowlist of the existing
  article components; a body that has ESM or a non-literal expression is refused, and no body is ever compiled
  and run. Rendered bodies are cached by post id and a hash of the body (ADR 0014).
- If the API cannot be reached, API-backed pages answer `503` with a static error page.
- New listings for kinds, topics and series; series navigation and related posts on post pages.
- Posts in German or Arabic fall back to English: each list shows the reader's language where a translation
  exists, else English; a fallback post opens in the reader's interface with its canonical on the English URL
  (ADR 0015).
- Post pages show the post's answered public questions (from Ask over the Docker network, on request, after
  the Content call that gives the ids, left out if Ask fails) and an inline "Ask about this post" island posting to the Ask API; `/blog/p/{id}` redirects to
  a post's current URL (ADR 0019).
- No sign-in in v1; links to Ask ("Work with me" on the Recruiter view and in the footer). Hosts the privacy
  notice, which covers Ask.

### 9.3 Ask site (`ask-web/`)

- Public answered questions rendered on request from the Ask API (good SEO, share previews, QAPage structured
  data), each showing the post it is about; asking, private and work conversations, return links, likes,
  My threads and the alert as client-side islands calling the Ask API (ADR 0019).
- Signs members in through Auth's `ask` client (same token handling as §6.3).

## 10. Gateway (Traefik)

- `api.sayedstack.com` routes by **path prefix** to the owning service, one prefix per service named after
  its domain, each versioned on its own (ADR 0012): `/content/v1/*` → Content, `/ask/v1/*` → Ask.
  The routing table lives in this repository (`docs/routing.md`, created in Project 0). A future
  service claims new prefixes (for example `/v1/members/*`) without changing existing URLs.
- **Operational paths** on the shared API host are namespaced per service and rewritten by Traefik:
  `api.sayedstack.com/ops/{service}/health` → the service's `/health` (used by monitoring and the deploy check),
  `api.sayedstack.com/ops/{service}/openapi.json` → its OpenAPI document.
- Shared middlewares are defined once in `infra/` through a Traefik **file provider** (dynamic config directory
  managed by Ansible) and referenced by name (`name@file`) from app labels: per-IP rate limit, request body size
  limit, security headers. CORS is handled by each service (it knows its allowed origins and methods).
- DNS points straight at the VPS (Cloudflare proxy off, verified 2026-12-05), so per-IP limits see real client
  IPs. If the proxy is ever turned on, Traefik must trust Cloudflare's IP ranges for forwarded headers first.
- `/internal/*` is never routed by Traefik.

## 11. Engineering standards (all services)

**Code structure: ports and adapters.** Each module has:

- `domain`: entities, value objects and rules; no framework, no database imports.
- `application`: use cases that orchestrate the domain through interfaces (ports).
- `adapters`: HTTP handlers, database repositories, GitHub/R2 clients, implementing the ports.
- Composition happens in one place (`main` / app factory). Business rules are testable without HTTP or a
  database.

**API conventions**

- Versioned paths per service (`/content/v1`, ADR 0012). Breaking changes mean a new version; additive
  changes do not.
- JSON, `snake_case` fields, UTC ISO-8601 timestamps, UUIDv7 IDs.
- Errors as `application/problem+json` (RFC 9457) with a stable `type` per error.
- Cursor pagination (`?cursor=&limit=`), maximum limit enforced.
- OpenAPI published by each HTTP service; frontends generate typed clients from it.

**Operations**

- Configuration from environment variables only, validated at startup (fail fast).
- Structured JSON logs to stdout with `request_id` (accepted from `X-Request-ID` or generated), `sub` when
  known, never tokens or secrets.
- `/health` (liveness, dependency-free, used by monitoring) and `/ready` (checks the database).
- Database migrations versioned in the repo and run as a one-off container (same image) before the new
  container starts; each repo's deploy script includes this step. Migrations follow **expand/contract**: every
  migration must work with the previous release too, because the automatic rollback restores the old image
  without undoing the schema. Destructive changes ship in a later release than the code that stops using them.
- Container: non-root, read-only filesystem, memory/CPU limits, Traefik labels, registered with `stackctl`.
- CI: lint, type-check, unit tests, integration tests against a real PostgreSQL (Testcontainers), image build.
  Deployment: immutable GHCR image per commit, existing deploy-and-rollback pattern.

**Security**

- Strict CORS allowlist; CSP on the frontends; no tokens in URLs or logs.
- Each service validates `iss`, `aud`, `exp`, signature (`kid` from cached JWKS) and required scope.
- Rate limits at the gateway and business limits in services.
- Each repository ships a short threat model (`docs/threat-model.md`).

## 12. Data and privacy

- **Ownership**: each service owns its database (`app_auth`, `app_content`, `app_ask`); no cross-database
  queries.
- **Backups (prerequisite)**: nightly `pg_dump` of every app database, encrypted, to a private Cloudflare R2
  bucket; 14 daily + 8 weekly retained through R2 lifecycle rules on separate prefixes; alert on failure; monthly
  restore test documented in the infra runbook. Backups are encrypted to a public key; the decryption key lives
  only off the server, in Sayed's password manager (ADR 0008), so neither losing nor compromising the VPS
  exposes them. Media lives in R2 already.
- Deleted accounts can remain inside backups for up to 8 weeks; the privacy notice says so.
- **Export**: `GET auth/v1/me/export` returns the user's Auth data and gathers each service's internal export.
- **Deletion**: §8.1. Ask deletes the member's questions and likes (not anonymised) in v1.
- **Anonymous asking** (ADR 0010, 0019): no account, but Ask processes IP addresses for abuse limits. It stores
  only a keyed hash, kept 7 days. Return keys are stored hashed. Anonymous conversations with no activity for
  12 months are deleted. A work conversation may hold a way to reach the asker (email or URL), deleted with
  the thread. Telegram notifications to Sayed carry no message text or contact details.
- **Privacy notice** page on the main site, covering Ask, listing what is stored, why, how long, and how to
  export/delete.

## 13. Key flows

**Sign in (browser app)**: app creates PKCE verifier → redirect to `auth/authorize?client_id&redirect_uri&
code_challenge&resource&scope&state` → no Auth session? → GitHub OAuth → `callback/github` → upsert user → set
Auth session cookie → redirect back with `code` → app calls `/token` with verifier → gets access token (memory)
and refresh cookie.

**Publish a post**: dashboard `POST /content/v1/admin/posts/{id}/publish` → Content sets status/published_at →
the next request for the post or a listing reads it from the API → live immediately.

**Ask and answer**: a visitor or member asks on `ask.sayedstack.com` or under a post (pending; an anonymous
asker gets a return link; a post reference is checked with Content) → Telegram tells Sayed → Sayed accepts
(public: open) or answers directly in the dashboard → public changes show on `ask-web` and under the post on
the next request → members like answers → the asker sees the answer through My threads (with the dot) or
the return link → public answers have their own page.

**Work conversation**: a recruiter opens "Work with me" (purpose, optional company, link and contact) → gets a
return link → Telegram tells Sayed → Sayed replies in the dashboard (or by mail to the contact given) → the
recruiter reads and replies through the return link; the thread alternates until Sayed closes it.

**Delete account**: member `DELETE auth/v1/me` → Auth deletes user, revokes tokens, records hook jobs → calls
`ask/internal/v1/user-deletions` with a service token → Ask deletes questions and likes (public
ones disappear on the next request) → Auth marks the hook done.

## 14. How the system grows (extension rules)

- **New feature in an existing domain**: new module or use case inside the owning service; new path under its
  existing prefix.
- **New service**: own repo, own database, own path prefix on `api.` (or own subdomain), verifies tokens via
  JWKS, registered with `stackctl`, added to `docs/routing.md` and an ADR.
- **New website**: register a public client in Auth; reuse the Content API or add its own service.
- **Email (when a provider is chosen)**: a Notifications service, plus SPF/DKIM/DMARC records in Cloudflare.
  At that point add an **outbox table** in each producing service and publish events through Redis Streams,
  so notifications subscribe instead of being called directly. Account deletion moves to the same events.
- **MCP server / agents**: §6.1. The MCP server will be built in TypeScript on Node with the official MCP SDK
  (decided 2026-12-06; its own ADR when it is built). Ask stays Python like Content (ADR 0006).
- **AI features** (learning plan Projects 2–3): separate Python services consuming the public Content API;
  they never read Content's database.

## 15. Not doing in v1

Email of any kind (welcome, newsletter, notifications) · Google or email-link sign-in · passwords · comments
(questions about a post take their place, ADR 0019) · real-time chat ·
members answering each other · bookmarks, reading progress, learning-path tracking · badges, reputation,
leaderboards · scheduled publishing · post revisions/history · rich WYSIWYG editor ·
an event bus or outbox · AI features · Client ID Metadata Documents, dynamic client registration, consent screen ·
distributed tracing · Kubernetes · a custom gateway · multi-tenant data.

## 16. Projects and order

Each project is built in its own conversation from its brief in `projects/`.

| # | Project | Repo | Depends on | Time box |
|---|---|---|---|---|
| 0 | Backups, gateway middlewares, deploy migration step | `infra` | none | 2 days |
| 1 | Auth service | `auth` (new) | 0 | 1 week |
| 2 | Content service (posts, kinds, topics, series, media, publishing) | `content` (new) | 1 | 1.5 weeks |
| 3 | Ask service (and its dashboard module) | `ask` (new) | 1, 4 | 2 weeks |
| 4 | Dashboard shell and content module | `dashboard` (new) | 1, 2 | 1 week |
| 5 | Site integration (blog from API) | `profile` | 2 | 1 week |
| 6 | Ask site | `ask-web` (new) | 1, 3 | 1 week |

5 can start once 2 is deployed, 6 once 3 is deployed. Project 4 comes before 3 so publishing does not wait
for Ask; the Ask project adds its inbox to the dashboard as a module (ADR 0016).

**Naming**: `stackctl` app names are `auth`, `content`, `ask`, `dashboard`, `ask-web` (so databases are
`app_auth`, `app_content`, `app_ask`)
and local folders are `~/sayedstack/<app>`. GitHub repositories are `elsayed85/sayedstack-<app>`. Because the
repo name differs from the app name and the infra FastAPI template is not used, each project creates its repo
itself and adopts it with `./stackctl register <app> --repository elsayed85/sayedstack-<app> ...`, then
provisions its database with `make provision-app APP=<app>`. Never `stackctl create`.

## 17. Left to the builder

Library choices within the stated stacks, exact table schemas and indexes, file layout inside the ports-and-
adapters structure, UI layout and styling details, exact rate-limit numbers, test file organisation. Each
project brief lists its own open items.
