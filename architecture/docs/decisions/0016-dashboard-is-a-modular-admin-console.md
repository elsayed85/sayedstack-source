# ADR 0016: The dashboard is a modular admin console, built content-first

Status: accepted (2026-12-06) · Changes Project 4 and the project order (design §9.1, §16)

## Context
The dashboard was planned as one project covering posts and the Ask inbox, styled to match the site, and
waiting for the Ask service (Project 3). Since then:

- The site (Project 5) and Content (Project 2) are live, but the blog is empty. The only way to publish is
  calling Content's admin API by hand.
- The dashboard will keep growing: content now, then managing users, then Ask, then analytics, and possibly
  more authors later (ADR 0011). It is the long-lived control surface of the platform, not a one-off editor.
- Only admins use it. Matching the public site's look adds work and buys nothing.

## Decision
- **Content first.** Project 4 depends on Auth and Content only (Projects 1 and 2). Its v1 is content
  administration: posts, topics, series and media. The Ask inbox moves into the Ask work (Project 3), which
  adds it to the dashboard as a module.
- **Later modules, in order:** users (needs Auth admin endpoints; its own ADR), Ask, analytics (data source
  decided in its own ADR). None of them is built in Project 4. The shell is built so each one is added
  without changing the others.
- **A shell plus domain modules.** The shell owns sign-in and session, layout and navigation, permission
  gating, error and empty states, and the design system. Each domain (`content`, later `users`, `ask`,
  `analytics`) is a self-contained module. A module has its own routes, a typed client generated from its
  service's OpenAPI document, its required scopes and its navigation entries, and it is registered in one
  place. Modules do not import each other. They share only the shell's public parts.
- **Permissions by scope, not by "is admin".** A module or action shows only when the token carries the
  scope it needs (`content:admin` now). A token with none of the dashboard's scopes sees the "not authorized"
  screen. More authors or roles later become scopes in Auth, not changes in the shell.
- **Its own admin design system, on Mantine.** The dashboard has a plain, dense admin UI. It does not follow
  the site's neo-brutalist style. It is built on [Mantine](https://mantine.dev), a complete React component
  library used as a versioned dependency: app shell, forms, tables, modals, notifications, dates, file
  drop zones and a command palette come ready, with accessible components and light and dark schemes.
  Design tokens live in one Mantine theme. Large data tables use TanStack Table (or Mantine React Table) when
  a module needs them.
- **Unchanged:** a static SPA (no server of its own), PKCE sign-in against Auth, access token in memory,
  refresh through the `rt_dashboard` cookie, and calls only to `api.sayedstack.com` and
  `auth.sayedstack.com` (design §6.3, §9.1).

## Alternatives
- **Wait for Ask and build everything at once** (the old plan): blocks publishing for weeks, and the Ask
  inbox would be built in parallel with an API that does not exist yet.
- **A separate admin app per service**: each is simpler, but sign-in, layout and design are duplicated, and
  the admin juggles several apps.
- **Reuse the site's styles**: consistent branding, but the site's components are built for reading, not for
  tables, forms and dense editing.
- **shadcn/ui** (Radix + Tailwind): popular, with ready dashboard blocks, but its components are copied into
  the repo and maintained by us. **Ant Design**: very complete, but heavy and with a strong look of its own.
  **MUI**: solid, but its advanced grid and date features are partly paid. **Admin frameworks** (refine,
  react-admin): fast CRUD screens, but they take over routing, data fetching and the module design.

## Consequences
- Project 4's "done" no longer includes answering an Ask question; the Ask project carries that.
- The module boundary needs some upfront care: the registry, the permission model and the shared API layer
  must be in place before the first module, even though v1 has only one.
- Users and analytics each need a design decision (and an Auth or new-service change) before they are built.
