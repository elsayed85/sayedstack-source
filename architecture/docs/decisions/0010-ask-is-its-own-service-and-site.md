# ADR 0010: Ask is its own service and site

Status: accepted (2026-12-06) · Supersedes the Ask parts of the v1 design (§7.2, §7.4, §8.2, §9.2) · Widened by ADR 0019 (threads, private conversations, work, questions on posts)

## Context
v1 put Ask Sayed inside the Content service and on the main site's `/ask` pages, with GitHub sign-in required
to ask. Before Content was built, Sayed chose to make Ask a product of its own, closer to
`ask.hossameldin.dev`: its own subdomain, anyone can ask without an account, questions can be public or
private, answers are grouped by topic, and people can like, share and follow up. Keeping that inside Content
would mix two products with different users, data and release pace in one service.

## Decision
- **Two new deployables** (ADR 0003): the **Ask service** (`ask`, Python/FastAPI, database `app_ask`) and the
  **Ask site** (`ask-web`, at `ask.sayedstack.com`). The Ask API lives on the shared API host under
  `api.sayedstack.com/ask/*` (routing table, ADR 0012).
- **Content keeps posts only** (posts, media, publishing). It stores no member data in v1, so it has no
  deletion or export hook.
- **Ask owns everything about questions**: questions, answers, topics, likes, follow-ups, visibility, and the
  member data that comes with them. Ask provides Auth's deletion and export hooks.
- **Anyone can ask; signing in adds more.** Without an account a visitor can ask (public or private) and come
  back to a private answer with a secret return link. Signing in with GitHub (through Auth, as a new `ask`
  client) adds likes, "My questions", the answered alert and an optional public name on the question.
- **Ask v1 features**: topics, public or private questions, likes on answered questions with "newest" and
  "most liked" sorting, follow-up questions linked to the answer they follow, share links with preview images.
- **Every question is moderated**: nothing appears publicly until Sayed accepts or answers it. Anonymous asking
  is protected by gateway rate limits, a per-IP limit in the service, a honeypot field and length limits.
- **Admin work happens in the dashboard.** The Ask service has its own admin scope, `ask:admin`, granted only
  to the `dashboard` client.
- **Each service feeds its own site.** `profile` reads Content; `ask-web` reads Ask. (Originally each service
  triggered its site's rebuild; ADR 0013 replaced that with rendering on request.)

## Alternatives
- **Keep Ask as a Content module with its own site**: less to run, but one service would own two products,
  and anonymous traffic would share a failure domain with publishing.
- **Ask only on the main site** (the v1 design): no separate identity for the product, and anonymous asking
  would add spam handling to the portfolio site.
- **Sign-in required to ask**: less spam, but the reference product shows that asking without an account is
  what makes people ask at all.

## Consequences
- Two more projects (Ask service, Ask site). Content's scope shrinks, so its time box holds.
- Auth changes, made in the Ask projects: register the `ask` client, add the `ask:admin` scope (dashboard
  only), and point `DELETION_HOOKS`/`EXPORT_HOOKS` at Ask. The `web` client drops `questions:write` and
  `votes:write` once the main site no longer signs people in.
- The main site no longer needs sign-in in v1; it links to `ask.sayedstack.com`. The privacy notice stays on
  the main site and covers Ask.
- Anonymous asking stores no account but does process IP addresses for rate limiting; the privacy notice
  must say so. Store only a keyed hash of the IP, kept short-term.

## Revisit when
Ask needs data Content owns (for example "related posts" under an answer): read it through Content's public
API, never its database.
