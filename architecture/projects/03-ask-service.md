# Project 3: Ask service (Python)

Time box: 2 weeks · Repo: `~/sayedstack/ask` (new; GitHub `elsayed85/sayedstack-ask`) · Host: `api.sayedstack.com/ask/*` (ADR 0012)

## Why

Ask is the one door to Sayed (ADR 0010, 0019): readers ask about a post (replacing comments), his audience asks
about anything, and recruiters and freelance clients reach him about work. Anyone can do it without an
account, publicly (questions) or privately (conversations); Sayed answers from the dashboard; public answers
become shareable pages on `ask.sayedstack.com` and appear under their post on sayedstack.com. Signed-in members
also like answers, follow their threads and get an answered alert.

Revised 2026-12-06 (ADR 0019): threads instead of questions; private conversations and work; questions about
a post; Telegram notifications; time box 1.5 → 2 weeks.

## Read first

- `architecture/docs/decisions/0019` (the model this project builds), `0010`, `0001`, `0005`, `0006`, `0013`,
  `0015` (translations), `0016` (dashboard modules)
- `architecture/docs/system-design.md`: §6.2–§6.4, §7.2–§7.4, §8.2 (`posts/by-id`), §8.3, §10–§14
- `architecture/docs/routing.md`
- Content's README, threat model and code layout (Project 2): same conventions, no shared code (ADR 0006)
- Auth's `docs/client-integration.md` ("Verify tokens", "Internal hooks") and ADR 0009
- The dashboard's README and its `content` module (Project 4): the shell, the registry, the API layer and the
  editor the inbox must match
- `infra/docs/deploy-an-app.md`, `infra/docs/stackctl.md`, design §16 "Naming"

## Prerequisites

Projects 1, 2 and 4 deployed. This project also opens small pull requests to:

- **`auth`**: add scope `ask:admin` (dashboard client only); register the `ask` client
  (`https://ask.sayedstack.com/auth/callback`, member scopes `account questions:write votes:write`); set
  `DELETION_HOOKS` and `EXPORT_HOOKS` to Ask's internal routes.
- **`content`** (ADR 0019): public `GET /content/v1/posts/by-id/{id}` (published only: the public post fields
  without the body, plus `translations` as `[{id, lang, slug}]`; `404 post-not-found` otherwise) and `id` on
  each item of `translations` on the post detail; both additive, with tests and a regenerated `openapi.json`.

## Build

1. **Skeleton**: same structure and operations standards as Content. Modules `threads` (threads, messages,
   return keys, post references, limits), `topics`, `likes`, `privacy` (deletion, export, retention jobs),
   `notify` (Telegram); routes under `/ask/v1`; route-security matrix test; OpenAPI checked in.
2. **Threads** (ADR 0019): kinds `question` (public, one asker message and at most one answer) and
   `conversation` (private, any number of messages); optional `work` block (purpose `hiring`/`freelance`,
   name, company, link, contact); optional post reference; follow-up link on questions; lifecycles of design
   §7.4 including illegal transitions. Markdown stored as source, rendered by the frontends with raw HTML off.
3. **Asking and coming back**: create anonymously or with a token. Anonymous creation returns a return key once
   (`ask_rk_` + 32 random bytes, stored SHA-256, lives as long as the thread); the key in `X-Ask-Key` reads the
   thread, writes in a conversation, or deletes it ("withdraw" is delete, not a status). Members do the same
   by `sub`, list My threads, edit a pending question, and claim threads by key. Nicknames on conversations
   only.
4. **Post references**: `post_id` on create is checked through Content (`CONTENT_API_URL`, internal network,
   short timeout) and stored with a `{lang, slug, title}` snapshot; `422 post-not-found` or `503`. Answering
   refreshes the snapshot best effort (never fails because of Content); "move to post" checks strictly. Public
   listing accepts up to 10 `post_id` values (a post's translation group), answered public questions only.
5. **Abuse limits** (config, ADR 0019 numbers): honeypot, lengths, per-IP (keyed HMAC, `IP_HASH_KEY`) limits on
   threads and messages, pending questions (3 per member, 5 per IP hash for anonymous askers), 5 asker
   messages in a row, IP blocks from "spam".
6. **Reading**: public questions (open and answered) by topic or post, newest or most liked, cursor
   pagination; a question with its follow-ups; topics with counts.
7. **Members**: like/unlike (idempotent, answered public questions only), answered alert (per-thread seen
   state, a count for the dot).
8. **Admin** (`ask:admin`): inbox list with counts per tab (Work, Conversations, Questions) and status, filters
   (status, post, general, topic), search, sort by age or likes; thread detail; accept, decline, answer, edit
   answer, reply, close, spam, assign topic, set or clear the post (re-checked with Content); topic CRUD.
9. **Notify**: Telegram message on a new work conversation and, batched, on other new threads and messages;
   thread kind and inbox link only (no text, topic, post or contact); best effort after commit; at most one per thread per 10 minutes.
10. **Privacy**: internal deletion and export routes (service token with `users:delete` / `users:export`,
    internal audience); a periodic in-process job (one runner via a PostgreSQL advisory lock) purges IP hashes
    after 7 days, expired blocks, and anonymous conversations idle for 12 months.
11. **Dashboard module** (ADR 0016, 0019, in `dashboard`): the `ask` module, registered in the shell and shown
    with `ask:admin`; nav badge with what waits. It must feel as fast and finished as the content editor, not
    a generic admin table:
    - split view: thread list and the open thread side by side; tabs Work / Conversations / Questions with
      counts; filter chips (status, about a post / general, one post, topic); search; sort by age or likes;
    - keyboard: `j`/`k` move, `Enter` open, `r` reply, `a` accept, `d` decline, `c` close, `e` edit answer,
      `/` search, `⌘Enter` send; shown in a shortcut sheet (`?`);
    - optimistic actions with undo where safe, prefetch of the next thread, reply drafts kept locally per
      thread, Markdown editor with preview (the content module's quick renderer style, its own copy);
    - a post context card (snapshot title, links to the live post via `sayedstack.com/blog/p/{id}` and to its
      editor in the content module by URL) and a note that a public answer also appears under the post;
    - work threads show the work block (purpose, company, link, contact with a copy button) at the top;
    - topic management.
12. **OpenAPI and health** on `api.sayedstack.com/ops/ask/...`; docs: README, threat model (return keys, IP
    hashes, contact details, CORS for the site's inline box, Telegram, Markdown), routing.md.

## Configuration to add

`CONTENT_API_URL` (`http://content:8000/content/v1`), `IP_HASH_KEY` (secret), `TELEGRAM_BOT_TOKEN`,
`TELEGRAM_CHAT_ID` (secrets, optional: no notifications without them), `CORS_ALLOWED_ORIGINS` (Ask site,
dashboard and `https://sayedstack.com`), `DASHBOARD_URL` (for inbox links).

## Not doing

Members answering each other, comments, real-time chat (WebSockets), email of any kind, AI answers,
reputation, publishing a private exchange, attachments.

## Done when

- Deployed behind the shared middlewares; health monitored; CI green.
- An anonymous visitor opens a private conversation, Sayed replies from the inbox, the visitor replies again
  through the return link; a recruiter opens a work conversation and Sayed gets a Telegram message; a member
  asks publicly about a post, Sayed answers, members like it, the member sees the alert; the answer is
  returned by the public listing for that post's id and its translations' ids.
- Account deletion through Auth removes the member's threads and likes.
- Tests cover scope and ownership on every route, return-key access (and that a key opens only its thread),
  lifecycle transitions including illegal ones, visibility (a conversation never appears publicly; under a
  post only answered questions), post reference checks (unknown, unpublished, Content down), pending, in-a-row
  and per-IP limits, spam blocks, like idempotency, retention purges, deletion and export via the internal
  routes, and that a Telegram message never contains message text.
- The dashboard inbox: component tests for the list, filters, keyboard and optimistic actions; one Playwright
  path (open a thread, answer it, see it move tab) against a mocked API.

## Could cut if over time

Editing pending questions (withdraw and re-ask instead), claiming threads by key, follow-ups, Telegram
notifications (the inbox badge stays), the export route (deletion stays), inbox search.

## Settled in ADR 0019 (were open items)

Return-key format and lifetime; per-IP numbers and hash retention (7 days); Ask topics stay separate from
Content topics (post questions do not need a topic).
