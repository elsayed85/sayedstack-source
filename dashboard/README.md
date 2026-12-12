# SayedStack dashboard

The admin app at `dashboard.sayedstack.com`: write, check and publish posts, and manage topics, series and media.
It is a static React app. It signs in through Auth (OAuth 2.1 with PKCE) and talks to the Content API. The design is
in `../architecture` (system design §7.3, ADR 0016 for modules, ADR 0017 for series order, ADR 0018 for the
preview).

## The preview

The editor opens in Split view on wide screens. "Site" frames the site's own page for the draft: each change is
sent to Content as a preview (`POST`/`PUT /content/v1/admin/previews`), and the site renders it at
`https://sayedstack.com/preview/{id}`, which reloads in place. Fit shows it at the column's width; Desktop and
Phone show those exact widths, scaled down. "Quick" renders locally and is the fallback when the site or Content
can't be reached. `dev:mock` has no site, so it always shows Quick.

## Run it

```bash
npm install
npm run dev:mock
```

`dev:mock` runs the app against a fake Auth and Content inside the browser, with a few seeded posts. Use it to try
the UI with no services running. It opens at http://localhost:5173.

Against the real services:

```bash
npm run dev
```

This expects Auth on http://localhost:8080 (`make run` in `../auth`) and Content on http://localhost:8000
(`make run` in `../content`). Auth's development client already allows `http://localhost:5173/auth/callback`.
`.env.development` holds those addresses.

## Check it

| Command                             | What it does                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------------- |
| `npm test`                          | Unit and screen tests (Vitest, Testing Library, MSW with a fake Content)                 |
| `npm run e2e`                       | Playwright: signs in, writes and publishes a post, and checks a non-admin is turned away |
| `npm run check`                     | Lint, format, types and unit tests, as CI runs them                                      |
| `bash scripts/check-image.sh IMAGE` | Runs a built image read-only and checks health, routing, caching and headers             |

After Content's API changes, run `npm run api:content` to refresh `src/modules/content/api/schema.d.ts` from
`../content/openapi.json`.

Ask's inbox lives in `src/modules/ask/` and uses its own generated API client (`npm run api:ask`, from
`../ask/openapi.json`). It includes Work, Conversations and Questions, per-thread reply drafts, keyboard
navigation, and five-second undo for decline, close and spam. `dev:mock` seeds both services locally.

## How it is built

- `src/shell/` holds sign-in, the session, the API client, problem handling, layout pieces and shortcuts.
  Modules import only from `@/shell`. `test/architecture.test.ts` enforces that.
- `src/modules/content/` is the content module: posts list, editor, topics, series and media.
- `src/app/registry.ts` lists the modules. The app requests the union of their scopes at sign-in and shows a
  module only when the token carries one of its scopes.
- The access token lives in memory only. The refresh token is Auth's `__Host-rt_dashboard` cookie. Refreshes are
  serialised across tabs with the Web Locks API.

### Add a module

1. Create `src/modules/<name>/index.tsx` exporting a `DashboardModule`: `id`, `label`, `scopes`, `basePath`,
   `routes`, `nav`, and optionally `commands`, `search`, `home` and `shortcuts`.
2. Add it to the list in `src/app/registry.ts`.

Nothing else changes. `test/registry.test.tsx` registers a stub module to prove it.

## Keyboard

`⌘K` opens the command palette (jump to any post, create any kind of post). `?` lists every shortcut. In the
editor: `⌘S` saves, `⌘⇧P` publishes, `⌘I` or `/` on an empty line inserts a block, `⌘\` cycles
Write/Split/Preview, `⌘.` toggles the side panel. On the posts list: `N` new post, `/` search, `J`/`K` move,
`Enter` open.

## Deploy

The image is nginx-unprivileged serving the build on port 8080, with a read-only root filesystem, a strict
Content-Security-Policy (frames only `https://sayedstack.com`, for the preview) and `/health`. `compose.production.yml` runs it behind Traefik. Pushing to `main` builds
and deploys once the repository variable `DEPLOY_ENABLED` is `true`; `.github/workflows/deploy.yml` can also be run
by hand.

Register the app once from `../infra`:

```bash
./stackctl register dashboard --repository elsayed85/sayedstack-dashboard --local-path ../dashboard --domain dashboard.sayedstack.com --service dashboard --compose-project sayedstack-dashboard --port 8080 --health-path /health --memory 64M --cpus 0.1
```

It needs no database and no secrets. The services already expect it: Auth's `config/clients.production.json`
lists `https://dashboard.sayedstack.com/auth/callback` for the `dashboard` client, and Content allows the
dashboard's origin for CORS by default (`CORS_ALLOWED_ORIGINS`).
