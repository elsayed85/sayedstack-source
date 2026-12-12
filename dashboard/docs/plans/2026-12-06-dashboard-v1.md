# Dashboard v1 (shell + content module) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sayed signs in at `dashboard.sayedstack.com`, writes a post, publishes it and sees it live, and the
whole flow is fast and pleasant enough that the dashboard is where writing happens.

**Architecture:** A static React SPA. A shell owns sign-in, session, layout, navigation, the command palette,
permission gating, errors and the Mantine theme. Domain modules (`content` in v1) register routes, navigation,
commands and required scopes in one registry and import only the shell's public barrel. Every API call goes
through one typed client layer (openapi-fetch + auth middleware + RFC 9457 parsing).

**Tech Stack:** Vite 8, React 19, TypeScript (strict), React Router 8 (data router), TanStack Query 5,
Mantine 9 (core, hooks, form, notifications, dropzone, spotlight, modals), openapi-typescript + openapi-fetch,
CodeMirror 6 (`@uiw/react-codemirror`, `@codemirror/lang-markdown`), unified + remark-parse + remark-mdx +
remark-gfm + remark-rehype + rehype-react for the preview, dnd-kit for ordering, Vitest + Testing Library +
MSW, Playwright, ESLint + Prettier, nginx-unprivileged.

**Spec:** `architecture/projects/04-dashboard.md`, design §6.3, §7.3, §9.1, §11, §13, ADRs 0010, 0011, 0016,
0017 (new, below). Auth contract: `auth/docs/client-integration.md`. Content contract: `content/openapi.json`.

**Swaps from the brief's stack (allowed by "builder may swap equivalents"):**

- `oauth4webapi` → a ~100-line `shell/auth/oauth.ts` written against Auth's documented contract. Auth's
  refresh grant takes the refresh token from the `__Host-rt_dashboard` cookie and no `refresh_token` field;
  oauth4webapi's refresh helper requires one. PKCE, state and `iss` checks are easy to test directly.
- The Markdown preview uses the unified pipeline with `remark-mdx`, so article components parse as JSX nodes
  and render as labelled placeholders instead of breaking the preview.

## Global Constraints

- TypeScript `strict: true`, `noUncheckedIndexedAccess: true`; no `any` in `src/` (lint error).
- Access token in memory only. Never `localStorage`; `sessionStorage` only for the PKCE verifier/state, the
  return path and the unsaved-edits stash.
- Calls go only to `VITE_API_BASE` (`https://api.sayedstack.com`) and `VITE_AUTH_ISSUER`
  (`https://auth.sayedstack.com`). Auth calls use `credentials: 'include'`; API calls don't.
- Client id `dashboard`; redirect URI `<origin>/auth/callback` (exact); `resource=https://api.sayedstack.com`;
  requested `scope` = union of registered modules' scopes (v1: `content:admin`). Auth answers
  `invalid_scope` for a scope outside the client's list, so never request one the client lacks.
- Modules import only `@/shell` (the barrel) and their own folder. They never import `@/app` or another module.
  The shell never imports `@/app` or a module.
- Every error a user can see comes from an RFC 9457 document and is shown in plain words with its
  `request_id` as "Reference".
- No invented users, numbers or impact in any copy (workspace rule). Empty states say what to do next.
- Don't push to `main` until Sayed asks (pushing deploys).
- Visual style: plain dense admin design of its own on one Mantine theme, light and dark. Not the site's style.

## The admin's journeys (UX contract)

The dashboard exists for five jobs. Each screen is designed around them, and the e2e test walks the first.

1. **Write and publish a post** (most frequent). Open the dashboard: it lands on Posts (no vanity "overview"
   page). `N`, the "New post" button or ⌘K → "New article" opens the editor with the title focused. Typing the
   title fills the slug until the slug is edited by hand. The draft is created on its first autosave and saves
   itself 1.5 s after typing stops. The checklist badge counts open errors; clicking a check focuses its
   field. Publish is one click when the checklist has no errors. When it has errors, the button says
   "Fix 2 issues" and lists them. After publishing, a toast and the header both offer "View live".
2. **Fix something in a published post.** ⌘K → type part of the title → Enter. A published post **never
   autosaves** (half-typed edits would go live). The header reads "Published · unsaved changes", and ⌘S or
   "Update live post" saves.
3. **Translate a post.** Editor menu → "Translate to…" → language. A new draft opens with the kind, translation
   key (created from the slug if missing), topics, series, cover and tags copied, and the source body shown
   read-only beside the editor for reference.
4. **Organise topics and series.** A series is an ordered collection, such as the MCP series. Its page lists
   its posts per language, drafts included, and dragging (or Alt+↑/↓) reorders them in one call (ADR 0017).
   Topics and series are created inline from the post editor's pickers ("Create topic 'MCP'") as well as on
   their own pages.
5. **Add images.** Drop or paste an image into the body. It uploads and inserts a `<Figure>` with the cursor on
   `alt`. Covers and social images have their own drop zones. Media lists uploads; clicking one copies its URL
   or a ready `<Figure>` snippet.

Cross-cutting rules: never lose work (unsaved-changes guard on navigation and unload; an expired session
stashes the edits before sign-in and restores them after; a 409 offers "Load latest" or "Overwrite with mine");
everything reachable from the keyboard (shortcuts listed under `?`); the API's own messages, never "Something
went wrong"; skeletons rather than spinners for lists; prefetch a post on row hover.

**Editor shortcuts (the brief's open item):** ⌘S save · ⌘⇧P publish (asks to confirm) · ⌘K command palette ·
⌘\ cycle Write / Split / Preview · ⌘. toggle the side panel · `/` at a line start or ⌘I opens the insert menu ·
`?` shortcut sheet · Esc leaves a field. In lists: `N` new, `/` search, `J`/`K` move, Enter open.

## Review Focus

1. **Arabic or German titles and the slug**: slugifying an Arabic title gives an empty string. Expect the slug
   to stay empty with a hint ("Write the slug in Latin letters"), and the draft not created until a valid slug
   exists. No crash, no `-` slug. Test in Task 7.
2. **Two tabs editing one post**: the second save gets `409 revision-conflict`. Expect the conflict dialog,
   never a silent overwrite, and autosave paused until it is resolved. Test in Task 7.
3. **Session expiring mid-edit, refresh failing**: expect the unsaved body stashed, the sign-in round trip,
   then the edits restored with a banner. Test in Task 3 (stash API) and Task 7 (editor uses it).
4. **Refresh racing across tabs and on a 401 storm**: five parallel requests getting 401 must trigger one
   refresh, not five, and each retries once. Test in Task 3.
5. **Body that doesn't parse as MDX while typing** (`<Callout` half written): the preview keeps the last good
   render and shows the parser's line and message. It never blanks or throws. Test in Task 8.

---

## File structure

```text
dashboard/
  index.html, vite.config.ts, tsconfig.json, eslint.config.js, .prettierrc, package.json
  playwright.config.ts, Dockerfile, nginx/default.conf, nginx/security-headers.conf
  compose.production.yml, deploy/remote-deploy.sh, .github/workflows/{ci,deploy}.yml
  openapi/content.json                    copy of content/openapi.json (npm run api:content)
  src/
    main.tsx                              boot: config → session.start() → render
    app/                                  composition root; nothing imports it
      registry.ts                         THE list of modules: [contentModule]
      App.tsx                             providers + router
      router.tsx                          buildRoutes(modules, grantedScopes)
      layout/AppLayout.tsx                Mantine AppShell, nav, user menu, colour scheme toggle
      layout/CommandPalette.tsx           Spotlight fed by module commands
      screens/{SignIn,NotAuthorized,NotFound,AuthCallback}.tsx
    shell/                                public parts for modules; index.ts is the barrel
      index.ts
      config.ts                           readConfig(env) → Config
      module.ts                           DashboardModule type, visibleModules()
      auth/oauth.ts                       PKCE, authorize URL, callback, token calls
      auth/session.ts                     in-memory token, scheduled + on-demand refresh (Web Locks)
      auth/stash.ts                       unsaved-edit stash across sign-in
      api/problem.ts                      ApiProblem, parseProblem, describeProblem, fieldErrors
      api/client.ts                       createApiClient<paths>(baseUrl, session)
      ui/theme.ts                         Mantine theme (tokens)
      ui/{PageHeader,EmptyState,ErrorState,ProblemAlert,StatusBadge,ShortcutSheet}.tsx
      ui/useShortcuts.ts, ui/useUnsavedGuard.ts, ui/relativeTime.ts
    modules/content/
      index.ts                            contentModule: routes, nav, commands, scopes
      api/schema.d.ts                     generated from openapi/content.json
      api/client.ts, api/keys.ts, api/hooks.ts   typed client + TanStack Query hooks
      posts/PostsPage.tsx, posts/filters.ts
      editor/EditorPage.tsx, editor/usePostDraft.ts, editor/form.ts, editor/slug.ts
      editor/BodyEditor.tsx, editor/insert.ts, editor/Preview.tsx, editor/preview.ts
      editor/panels/{PostPanel,CoverPanel,SeoPanel,ChecklistPanel}.tsx, editor/SearchPreview.tsx
      editor/PublishButton.tsx, editor/ConflictDialog.tsx, editor/translate.ts
      mdx/catalog.ts                      the 19 article components: name, label, snippet
      taxonomy/TopicsPage.tsx, taxonomy/SeriesPage.tsx, taxonomy/SeriesOrder.tsx, taxonomy/TermDrawer.tsx
      media/MediaPage.tsx, media/useUpload.ts, media/ImageDrop.tsx
      site.ts                             livePostUrl(lang, slug)
  test/
    setup.ts, msw/{server,content-fixtures,auth}.ts, render.tsx (providers for tests)
    architecture.test.ts                  import boundaries
    registry.test.tsx                     a stub module plugs in with one registry entry
  e2e/publish.spec.ts                     Playwright happy path with mocked API and Auth
```

---

### Task 0: Content: series filter, summary fields and atomic series order (ADR 0017)

Repo `content/`, branch `series-order`. Follows Content's own TDD and layering (README "Layout").

**Files:**

- Modify: `src/content/posts/application/ports.py` (`AdminPostFilter.series_id`, `PostRepository.list_series_posts`, `set_series_positions`)
- Modify: `src/content/posts/application/taxonomy.py` or new `src/content/posts/application/series_order.py` (`SeriesOrderService.reorder`)
- Modify: `src/content/posts/adapters/{repositories,schemas,http}.py`
- Modify: `openapi.json` (`make openapi`), `tests/api/test_route_security.py` classification
- Test: `tests/unit/...series_order...`, `tests/api/test_series_order.py`

**Interfaces — Produces:** `GET /content/v1/admin/posts?series_id=` ; `AdminPostSummaryOut.series: SeriesPlacementOut | null`, `.translation_key: str | null`; `PUT /content/v1/admin/series/{term_id}/order` body `SeriesOrderIn {lang: Lang, post_ids: list[uuid] (max 1000)}` → 200 `list[AdminPostSummaryOut]` in order; errors `404 series-not-found`, `422 series-order-mismatch` (detail names missing/extra ids).

- [ ] **Step 1: Failing API tests:** reorder three posts `[c, a, b]` → positions 1,2,3 and each moved post's revision +1, unmoved post's revision unchanged; a swap of two posts works (no unique collision); ids missing one post → 422 `series-order-mismatch` and nothing changed; an id from another language → 422; duplicate id → 422; unknown series → 404; `series_id` filter returns drafts and published of that series only; summaries include `series` and `translation_key`.
- [ ] **Step 2:** Run `uv run pytest tests/api/test_series_order.py -q` → FAIL (404 route).
- [ ] **Step 3:** Implement. Renumber in one transaction under `FOR UPDATE`: first move every listed post to `position + 100000`, then to its final position (the DB check is only `>= 1`; the domain's ≤1000 rule applies to the final values). Classify the route as admin in the security matrix; `make openapi`.
- [ ] **Step 4:** `make check` → all green.
- [ ] **Step 5:** Commit `feat(series): reorder a series' posts in one call; series filter on admin posts (ADR 0017)`.

### Task 1: Scaffold, tooling, theme and CI

**Files:** project config files listed above, `src/main.tsx`, `src/shell/ui/theme.ts`, `test/setup.ts`, `.github/workflows/ci.yml`

**Interfaces — Produces:** `npm run dev|build|test|lint|typecheck|format:check|e2e|api:content`; path alias `@/` → `src/`; `theme: MantineThemeOverride` (primary `indigo`, `defaultRadius: 'sm'`, system font stack, `components` defaults `size: 'sm'`).

- [ ] **Step 1:** Write `src/shell/ui/theme.test.ts`: theme's primaryColor is `indigo`, `defaultRadius` is `sm`, and both colour schemes render a Mantine `Button` without console errors (render inside `MantineProvider` with `forceColorScheme`).
- [ ] **Step 2:** `npm test` → FAIL (module missing).
- [ ] **Step 3:** Create the Vite React TS project, add deps, theme, ESLint (typescript-eslint strict, react-hooks, `no-explicit-any` error), Prettier, Vitest (jsdom, `test/setup.ts` with jest-dom, matchMedia/ResizeObserver stubs for Mantine), CI running lint, typecheck, test, build, e2e and `docker build`.
- [ ] **Step 4:** `npm run lint && npm run typecheck && npm test && npm run build` → all pass.
- [ ] **Step 5:** Commit `build: scaffold Vite + React + Mantine with lint, tests and CI`.

### Task 2: Config, problems and the typed API client

**Files:** `src/shell/config.ts`, `src/shell/api/problem.ts`, `src/shell/api/client.ts`, tests beside them.

**Interfaces — Produces:**

- `readConfig(env: Record<string, string | undefined>): Config` where `Config = { apiBase: string; authIssuer: string; clientId: 'dashboard'; siteUrl: string; redirectUri: string }`; throws listing every missing/invalid var.
- `class ApiProblem extends Error { status; type; slug; title; detail?; requestId?; errors: FieldError[]; checks: Check[]; currentRevision?: number }`; `parseProblem(res: Response, body: unknown): ApiProblem` (non-problem bodies → synthetic `type` `http-<status>`; network failure → `network-error`); `describeProblem(p): { title: string; message: string; reference?: string }`; `fieldErrors(p): Record<string, string>` keyed by dotted field (`seo.title`) from both `invalid-post` `errors[].field` and `validation-error` `errors[].loc` (drop leading `body`).
- `createApiClient<Paths>(baseUrl, auth: TokenSource): Client<Paths>` where `TokenSource = { getToken(): Promise<string | null>; refresh(): Promise<string | null> }`. Middleware adds `Authorization: Bearer`, on 401 calls `refresh()` once and retries; a second 401 → `ApiProblem` 401. Non-2xx → throws `ApiProblem`. `unwrap()` helper returns `data` or throws.

- [ ] **Step 1: Failing tests:** `readConfig({})` throws naming `VITE_API_BASE` and `VITE_AUTH_ISSUER`; `fieldErrors` maps `{loc:['body','seo','title']}` → `'seo.title'`; `describeProblem` of `publish-blocked` says "Fix the checklist errors first"; `revision-conflict` exposes `currentRevision`; client (MSW) sends the bearer, retries once after 401 with the refreshed token, throws `ApiProblem` with `requestId` on 422, maps `TypeError` from fetch to `network-error`.
- [ ] **Step 2:** `npx vitest run src/shell/api src/shell/config` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat(shell): config, RFC 9457 problems and the typed API client`.

### Task 3: Sign-in and session

**Files:** `src/shell/auth/{oauth,session,stash}.ts`, `src/app/screens/{SignIn,AuthCallback}.tsx`, tests.

**Interfaces — Produces:**

- `oauth.ts`: `createPkce(): Promise<{verifier; challenge; state}>`; `authorizeUrl(cfg, pkce, scope: string): string` (params `response_type=code, client_id, redirect_uri, code_challenge, code_challenge_method=S256, state, scope, resource=<apiBase>`); `beginSignIn(cfg, scope, returnTo)` stores `{verifier, state, returnTo}` in `sessionStorage['dashboard.signin']` and navigates; `completeSignIn(cfg, url: URL): Promise<TokenSet & {returnTo}>` checks state, `iss === authIssuer`, `error`; `exchangeCode`, `refreshGrant` (body `grant_type=refresh_token&client_id=dashboard`, `credentials:'include'`), `logout` (`POST /logout`). `TokenSet = { accessToken; expiresAt: number; scopes: string[]; user: {sub; name; login; picture} }` (user decoded from the JWT payload for display only; never trusted for authorization, the API checks).
- `session.ts`: `createSession(cfg, deps?)` → `{ start(): Promise<'signed-in' | 'signed-out'>; getToken(); refresh(); signIn(returnTo?); signOut(); subscribe(fn); current(): TokenSet | null }`. Refresh runs inside `navigator.locks.request('dashboard-auth-refresh')` (fallback: in-tab promise when `locks` is absent), coalesces concurrent callers onto one promise, schedules itself 60 s before `expiresAt`, and on `invalid_grant` sets state `expired` (subscribers see it).
- `stash.ts`: `stashEdits(key: string, value: unknown)`, `takeStash<T>(key): T | null` (reads and deletes), `onBeforeSignIn(fn)` registry the session calls before redirecting.
- Boot rule: `start()` refreshes silently; on `signed-out` the app redirects to sign-in automatically unless `sessionStorage['dashboard.signedOut']` is set (set by `signOut()`), in which case it shows the SignIn screen with one "Sign in with GitHub" button.

- [ ] **Step 1: Failing tests:** challenge is base64url S256 of verifier (known vector from RFC 7636 appendix B); authorize URL has all params and `scope=content:admin`; callback with wrong `state` → error "Sign-in was interrupted. Try again."; wrong `iss` → error; `error=access_denied` → readable error; five concurrent `refresh()` calls hit `/token` once; `invalid_grant` → state `expired`; refresh is scheduled at `expiresAt - 60s` (fake timers); `signIn()` runs `onBeforeSignIn` handlers before navigating; `takeStash` returns once then null.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; `AuthCallback` screen shows a centred loader then `navigate(returnTo, {replace:true})`, or the error with "Try again".
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat(shell): PKCE sign-in, in-memory session with cross-tab refresh`.

### Task 4: Module registry, routes, permission gating, layout and command palette

**Files:** `src/shell/module.ts`, `src/app/{registry,router,App}.tsx`, `src/app/layout/*`, `src/app/screens/{NotAuthorized,NotFound}.tsx`, `test/architecture.test.ts`, `test/registry.test.tsx`.

**Interfaces — Produces:**

```ts
export interface DashboardModule {
  id: string; // 'content'
  label: string; // nav group label
  scopes: string[]; // shown when the token has ANY of these
  basePath: string; // '/content'
  routes: RouteObject[]; // relative to basePath
  nav: { label: string; path: string; icon: ComponentType; shortcut?: string }[];
  commands?: (ctx: CommandContext) => Command[]; // static actions for ⌘K
  search?: (query: string, ctx: CommandContext) => Command[]; // dynamic results (e.g. posts by title)
  home?: string; // path the app lands on if this is the first visible module
}
export function visibleModules(all: DashboardModule[], scopes: string[]): DashboardModule[];
export function requestedScopes(all: DashboardModule[]): string; // sorted, space-joined union
```

`CommandContext = { navigate; queryClient }`. `buildRoutes(modules, scopes)` returns: `/auth/callback`, then the layout route with each visible module's routes under its `basePath`, index redirect to the first visible module's `home`, `*` → NotFound. No visible modules → every path renders NotAuthorized (shows the signed-in login and a "Sign out" button, copy: "This account can't use the dashboard. Sign in with an admin account, or ask the owner for access.").

Layout: Mantine `AppShell` with a 220 px navbar (module groups, active state, shortcut hints), header with ⌘K search button, colour-scheme toggle and user menu (avatar, login, Sign out). Navbar collapses on mobile. `?` opens `ShortcutSheet`.

- [ ] **Step 1: Failing tests:** `architecture.test.ts` scans `src/**/*.ts(x)` import specifiers: files in `src/modules/<a>/` never import `@/app`, `@/modules/<b>` (b≠a), or a deep `@/shell/...` path; `src/shell/` never imports `@/app` or `@/modules`. `registry.test.tsx` defines a stub module (`id:'stub'`, scope `stub:read`, one route rendering "Stub home") and, by passing `[contentModule, stub]` to `buildRoutes`, shows its nav entry and route render with token scopes `['stub:read']`, while the content nav is hidden; with scopes `[]` NotAuthorized renders; `requestedScopes` returns `'content:admin stub:read'`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement shell types, router builder, layout, palette (Mantine Spotlight; actions = all visible modules' `commands` + nav entries; `search` results merged as the user types).
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat(shell): module registry, scope gating, layout and command palette`.

### Task 5: Content API hooks and the posts list

**Files:** `openapi/content.json`, `src/modules/content/api/*`, `src/modules/content/posts/*`, `src/modules/content/index.ts`, `src/modules/content/site.ts`, `test/msw/content-fixtures.ts`.

**Interfaces — Produces:**

- `contentApi = createApiClient<paths>(cfg.apiBase, session)` (constructed by the module from `useShell()` context; shell exposes `useShell(): { config; session; api<P>() }`).
- Hooks: `useAllPosts()` (loads every page of `GET /admin/posts?limit=100`, cached under `['content','posts']`; the blog is small, so search and filters run client-side and are instant), `usePost(id)`, `useTopics()`, `useSeries()`, `useMedia()`, mutations `useCreatePost`, `useSavePost`, `usePublish`, `useUnpublish`, `useDeletePost`, `useTermMutations(kind)`, `useReorderSeries`, `useUpload`. Mutations update the cache with the server's answer (no refetch flash).
- `filterPosts(posts, f: {q?; status?; kind?; lang?; topic?}): PostSummary[]` sorted by `updated_at` desc; filters live in the URL search params.
- `livePostUrl(siteUrl, lang, slug)` → `en`: `${site}/blog/${slug}/`, else `${site}/${lang}/blog/${slug}/`.
- Posts page: status tabs with counts (All, Drafts, Published), search box, kind/language/topic selects, table columns Title (+ slug muted), Kind, Status badge, Language, Topics (chips, max 2 + "+1"), Updated (relative, exact on hover). Row hover prefetches the post. Keys `N`, `/`, `J`/`K`, Enter. Skeleton rows while loading; empty states: no posts ("Write your first post" button) vs no matches ("No posts match these filters" + "Clear filters").

- [ ] **Step 1: Failing tests:** `filterPosts` by text matches title and slug case-insensitively; by status/kind/lang/topic; `livePostUrl('https://sayedstack.com','de','x')` → `https://sayedstack.com/de/blog/x/`; `useAllPosts` follows `next_cursor` until null; PostsPage renders rows from MSW, counts per tab, empty state CTA, filter state round-trips through the URL, pressing `n` navigates to `/content/posts/new`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** `npm run api:content` (copies `../content/openapi.json`, runs openapi-typescript), implement.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat(content): typed Content client, query hooks and the posts list`.

### Task 6: Topics and series

**Files:** `src/modules/content/taxonomy/*`.

**Interfaces — Produces:** routes `/content/topics`, `/content/series`, `/content/series/:id`. `TermDrawer` edits slug + per-language name/description (en required; de/ar tabs optional, a dot marks a filled language). `SeriesOrder` lists a series' posts for one language (`useAllPosts` filtered by `series.series_id` and `lang`) in position order; drag handle and Alt+↑/↓ reorder; saving calls `useReorderSeries(seriesId, lang, ids)` immediately (optimistic, rolled back with the problem shown on failure). Post counts per topic/series come from `useAllPosts`. Delete shows Content's `in-use` problem readably and links to the filtered posts list.

- [ ] **Step 1: Failing tests:** creating a topic with only `en` posts `{slug, translations:{en:{name, description}}}`; slug auto-fills from the English name until edited; deleting a used topic shows "Still used by posts" with a "Show posts" link to `/content/posts?topic=<id>`; series page orders by position; Alt+↓ on the first row sends `PUT .../order` with the new ids; a 422 from that call restores the old order and shows the problem.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Pass.
- [ ] **Step 5:** Commit `feat(content): topics and series with drag-to-reorder`.

### Task 7: The post editor (form, autosave, publish, conflicts)

**Files:** `src/modules/content/editor/{EditorPage,usePostDraft,form,slug,translate,PublishButton,ConflictDialog,SearchPreview}.tsx|ts`, `editor/panels/*`.

**Interfaces — Produces:**

- `slugify(title: string): string` (NFKD, strip marks, Latin letters/digits, single hyphens, max 80; returns `''` when nothing Latin remains).
- `PostForm` (Mantine `useForm`) with the fields of `PostIn`; `toPostIn(form)`/`toReplaceIn(form, revision)` drop kind-specific fields that `KIND_FIELDS` doesn't allow (talk: `event_name, event_date, external_url, slides_url, video_url`; link: `external_url`; others none), turn empty strings into `null`, and drop `cover` when its URL is empty.
- `usePostDraft(id | 'new', init?)` → `{ form, status: 'new'|'saving'|'saved'|'dirty'|'conflict'|'error', savedAt, revision, post, save(): Promise<void>, publish(), unpublish() }`. Autosave: drafts only, 1500 ms debounce, never while `conflict`, never before `title` and a valid `slug` exist. First save `POST`s, then `navigate(replace)` to `/content/posts/:id`. Published posts save only via `save()`.
- Layout: header (back, title, StatusBadge, save state "Saved · 10 s ago" / "Unsaved changes", Write|Split|Preview segmented control, Save/Update, PublishButton, "View live" when published, menu: Translate to…, Copy live URL, Unpublish, Delete). Main column: borderless large title input, description (counter vs 300), then the body editor (Task 8) filling the height. Side panel (360 px, ⌘. toggles) tabs: Post (kind segmented control, language, slug with live URL preview, topics multi-select with inline create (max 3), tags (max 10), series select with inline create + position, translation key, kind fields), Cover (drop zone, alt (required when an image is set), credit, caption), SEO (title/description overrides with counters (title ≤60 green, description 70–160 green), social image drop zone with "1200×630" hint, alt, canonical, noindex switch, `SearchPreview` showing how the post looks in search results), Checklist (badge = error count; errors then warnings; click → switches to the panel and focuses the field named by `check.field`).
- `PublishButton`: disabled with "Fix N issues" popover when any `checks` level `error`; a `publish-blocked` problem updates checks from `problem.checks`. Publishing a dirty post saves first. ⌘⇧P asks to confirm.
- `ConflictDialog` on `revision-conflict`: "Load latest" (discard mine, reload) / "Overwrite with mine" (retry with `currentRevision`).
- `translate.ts`: `translationDraft(source: AdminPost, lang): PostForm` copies kind, topics, series (same series, next free position for that language), cover, tags, details; sets `translation_key = source.translation_key ?? source.slug` and, when the source had none, saves the source with that key first.
- Session expiry: the editor registers `onBeforeSignIn` to `stashEdits('post:'+id, form.values)`, and on mount `takeStash` restores with a banner "Restored your unsaved changes from before you signed in again".
- `useUnsavedGuard(dirty)` blocks in-app navigation (React Router `useBlocker` → confirm modal) and sets `beforeunload`.

- [ ] **Step 1: Failing tests:** `slugify('Hello, MCP World!')` → `hello-mcp-world`; `slugify('مرحبا')` → `''` and the slug field shows "Write the slug in Latin letters" and no POST is sent; `toPostIn` for a `note` drops `details.external_url`; typing a draft title waits 1.5 s then POSTs once and lands on `/content/posts/<id>`; editing a published post never PUTs until ⌘S; a 409 opens the conflict dialog and autosave stops; "Overwrite with mine" PUTs with `current_revision`; checklist click on `seo.title` opens the SEO tab and focuses that input; publish with an error check is disabled and lists the error; publish success shows "View live" linking to `livePostUrl`; stashed edits restore with the banner; translation draft copies topics/series/kind and sets the key.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Pass.
- [ ] **Step 5:** Commit `feat(content): post editor with autosave, checklist, SEO, publish and conflicts`.

### Task 8: Body editor, insert menu, preview and media

**Files:** `src/modules/content/editor/{BodyEditor,insert,Preview,preview}.tsx|ts`, `src/modules/content/mdx/catalog.ts`, `src/modules/content/media/*`.

**Interfaces — Produces:**

- `catalog: { name: ArticleComponentName; label: string; description: string; snippet: string; group: 'Text'|'Code'|'Media'|'Data'|'Links' }[]` with all 19 names from `profile/src/lib/mdx/components.ts`, snippets taken from `profile/docs/WRITING.md` (CodeMirror snippet syntax `${alt}` for tab stops).
- `BodyEditor` (CodeMirror 6, markdown language, line wrapping, ⌘S/⌘K/⌘\ passed through): `/` at a line start or ⌘I opens the insert menu (searchable list of catalog + "Image…" + "Code block"), choosing inserts the snippet with tab stops; dropping or pasting an image file uploads it and inserts `<Figure src="URL" alt="${}" caption="" />` with the cursor in `alt` (a placeholder line "Uploading image.png…" is replaced when done, removed with a toast on error).
- `renderPreview(mdx: string): { tree: ReactNode } | { error: { line?: number; message: string } }`: unified (remark-parse, remark-gfm, remark-mdx, remark-rehype with handlers turning `mdxJsxFlowElement`/`mdxJsxTextElement` into `<div class="mdx-placeholder" data-component="Callout">` showing the component name and its `title`/`caption` attribute, and dropping ESM/expressions), rehype-react. `Preview` keeps the last good tree and shows the error line under it. Debounced 200 ms.
- `useUpload()` → `upload(file): Promise<MediaOut>`; client-side guard: images only, ≤ 5 MiB ("Images up to 5 MB" before sending). `ImageDrop` (Mantine Dropzone) for cover and social image, showing the thumbnail and dimensions; for the social image it warns when not 1200×630.
- Media page `/content/media`: drop zone at the top, grid of thumbnails with filename, size and dimensions; click → menu "Copy URL" / "Copy Figure snippet" (clipboard + toast). "Load more" by cursor.

- [ ] **Step 1: Failing tests:** catalog has exactly the 19 names of the site's list; `renderPreview('# Hi\n\n<Callout tone="tip" title="Note">x</Callout>')` renders an `h1` and a placeholder labelled "Callout · Note"; `renderPreview('<Callout')` returns `error.line === 1`; Preview keeps the previous output on error; `insertSnippet` for `Figure` places the cursor at `alt`; `useUpload` refuses a 6 MiB file without a request; media page copy puts the URL on the clipboard.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Pass.
- [ ] **Step 5:** Commit `feat(content): MDX editor with insert menu, image uploads, preview and media`.

### Task 9: End-to-end happy path

**Files:** `e2e/publish.spec.ts`, `e2e/mock-backend.ts`, `playwright.config.ts`.

Playwright runs `vite preview` of a build with `VITE_API_BASE=http://api.test`, `VITE_AUTH_ISSUER=http://auth.test`. `page.route` serves Auth (`/authorize` → 302 to `/auth/callback?code&state&iss`, `/token` for both grants, `/logout`) and an in-memory Content (posts, topics, publish).

- [ ] **Step 1:** Spec: open `/` → redirected through sign-in → Posts empty state → "Write your first post" → type title, body via insert menu (Callout) → choose topic (inline create "MCP") → checklist shows no errors → Publish → "View live" link equals `http://site.test/blog/<slug>/`. Second spec: token with scope `account` only → "This account can't use the dashboard".
- [ ] **Step 2:** `npm run e2e` → FAIL until wired.
- [ ] **Step 3:** Fix what the spec reveals.
- [ ] **Step 4:** `npm run e2e` → PASS.
- [ ] **Step 5:** Commit `test: end-to-end publish and not-authorized paths`.

### Task 10: Image, nginx, CSP, Compose, deploy and docs

**Files:** `Dockerfile`, `nginx/*.conf`, `compose.production.yml`, `deploy/remote-deploy.sh` (from `infra/templates/app`), `.github/workflows/deploy.yml`, `README.md`, `docs/what-i-learned.md`, `test/nginx.test.ts` (or `scripts/check-image.sh` in CI).

- nginx-unprivileged (alpine) on 8080, read-only root with `/tmp` tmpfs (pid and temp paths in `/tmp`); SPA fallback `try_files $uri /index.html`; `/assets/*` `Cache-Control: public, max-age=31536000, immutable`; `index.html` `no-cache`; `GET /health` → 200 `ok`; `server_tokens off`.
- CSP (on every response): `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://media.sayedstack.com https://avatars.githubusercontent.com; connect-src 'self' https://api.sayedstack.com https://auth.sayedstack.com; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'` (`'unsafe-inline'` styles: Mantine's style props and CodeMirror's injected styles need it; scripts stay strict). Also `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- Compose: service `dashboard`, image `ghcr.io/elsayed85/sayedstack-dashboard:${IMAGE_TAG:?}`, `read_only`, `cap_drop: [ALL]`, `no-new-privileges`, limits `cpus 0.1`, `memory 64M`, healthcheck `wget -qO- http://127.0.0.1:8080/health`, labels: router `dashboard` rule ``Host(`dashboard.sayedstack.com`)``, `websecure`, certresolver `cloudflare`, middlewares `security-headers@file`, port 8080, `sayedstack.monitoring.url=https://dashboard.sayedstack.com/health`.
- README: run (`npm run dev` against local Auth on :8080 and Content on :8000; Auth's dev client already lists `http://localhost:5173/auth/callback`), test, add-a-module guide, deploy (`./stackctl register dashboard --repository elsayed85/sayedstack-dashboard --local-path ../dashboard --domain dashboard.sayedstack.com --service dashboard --compose-project sayedstack-dashboard --port 8080 --health-path /health --memory 64M --cpus 0.1`, no `--database`).

- [ ] **Step 1:** Failing check: a CI step builds the image, runs it read-only, and asserts `/health` 200, `/content/posts/x` serves `index.html`, CSP header present, `/assets/*.js` immutable.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Pass locally with Docker.
- [ ] **Step 5:** Commit `build: nginx image with CSP, Compose with Traefik labels, deploy workflow, docs`.

Not in this plan, done only when Sayed asks: creating the GitHub repo, `stackctl register`, pushing `main` (deploys),
deploying Content's `series-order` branch.
