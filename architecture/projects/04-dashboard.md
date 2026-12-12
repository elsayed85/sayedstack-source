# Project 4: Dashboard (TypeScript + React)

Time box: 1 week · Repo: `~/sayedstack/dashboard` (new; GitHub `elsayed85/sayedstack-dashboard`) · Host: `dashboard.sayedstack.com`

## Why

The platform's admin console (ADR 0016). v1 is where Sayed writes and publishes posts, replacing calls to
Content's admin API by hand. Only the admin uses it in v1 (more authors may come later, ADR 0011), but it will
grow: users, Ask and analytics come later as modules, so the shell is built for that from the start.

Revised 2026-12-06: posts gained kinds, topics, series and an SEO section (ADR 0011). Built content-first with its
own admin design; the Ask inbox moved to the Ask project (ADR 0016).

## Read first

- `architecture/docs/system-design.md`: §6.3 (browser tokens), §7.3, §7.4, §9.1, §11 (security), §13
- `architecture/docs/decisions/0010`, `0011`, `0016`
- Content's OpenAPI document and README (Project 2); Auth's README and metadata (Project 1)
- `profile/docs/WRITING.md` and `profile/src/lib/content/` (the MDX components authors use and how the site
  renders them)

## Prerequisites

Projects 1 and 2 deployed; `dashboard` registered as a client in Auth with its redirect URI. Repo created by
this project and adopted with `stackctl register dashboard ...` (design §16 "Naming").

## Build

1. **Shell** (ADR 0016): Vite + React + TypeScript (strict), routing, data fetching with caching, the admin
   design system (one Mantine theme with tokens, light and dark), app layout and navigation, error and
   empty states, lint/format/test in CI, nginx-unprivileged image, Compose with Traefik labels, CSP.
2. **Modules**: one registry where a module declares its routes, navigation entries and required scopes; a
   shared API layer (typed clients generated from each service's OpenAPI, RFC 9457 errors, auth header,
   refresh on 401). Modules never import each other. v1 has one module, `content` (posts, taxonomy, media).
3. **Sign-in**: PKCE flow against Auth; access token in memory; silent refresh via the `rt_dashboard` cookie on
   Auth, serialised across tabs with the Web Locks API; sign-out; modules and actions shown by scope; a "not
   authorized" screen for tokens with none of the dashboard's scopes.
4. **Posts**: list (kind, status, language, topic, updated), editor in three parts: content (MDX source in a
   code editor with a preview and an insert menu for the site's article components; the preview is the site's
   own rendering of the draft (ADR 0018), with the dashboard's quick renderer as the offline fallback), cover (image, alt, credit, caption) and SEO (title/description overrides with length
   counters, social image, canonical, noindex, a search-result preview and Content's SEO checklist); kind-
   specific fields; topics, tags, series and position; save draft, publish/unpublish with clear status and
   a link to the live post.
5. **Topics and series**: list, create, edit, reorder posts in a series.
6. **Media**: upload from the editor (cover and inline), insert the URL; a simple list of uploaded files.
7. **Errors and states**: loading, empty, RFC 9457 errors shown readably, expired session handled by refresh then
   sign-in.

## Stack (builder may swap equivalents)

Vite, React, React Router, TanStack Query, `openapi-typescript` + `openapi-fetch`, `oauth4webapi`, CodeMirror 6,
Mantine (components, forms, notifications, dates, dropzone, Spotlight; ADR 0016), Vitest + Testing Library, Playwright for one end-to-end happy path against a mocked API.

## Not doing

The Ask inbox (Ask project), user management and analytics (later modules, ADR 0016), WYSIWYG editing, live
rendering of MDX components, multi-user roles, scheduled publishing, offline drafts.

## Done when

- Deployed at `dashboard.sayedstack.com`; Sayed signs in with GitHub, writes a post, publishes it, and it
  appears on the site at once.
- A non-admin GitHub account sees only the "not authorized" screen.
- Adding a module needs only a new module folder and one registry entry (shown by a test or a stub module).

## Could cut if over time

Media list page (upload-in-editor only), Markdown preview (source only).

## Open items for this conversation

Editor shortcuts. Visual style is settled: a plain admin design of its own, not the site's (ADR 0016).
