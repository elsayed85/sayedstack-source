# Project 6: Ask site

Time box: 1 week · Repo: `~/sayedstack/ask-web` (new; GitHub `elsayed85/sayedstack-ask-web`) · Host: `ask.sayedstack.com`

## Why

The front door of Ask Sayed (ADR 0010, 0019): the one place anyone reaches Sayed. Ask a public question,
start a private conversation, or talk about work (recruiters, freelance); read answers by topic or post and
share them. Separate from the portfolio site but recognisably part of SayedStack.

Revised 2026-12-06 (ADR 0019): threads (questions and private conversations), work conversations, post chips,
return links in the URL fragment.

## Read first

- `architecture/docs/system-design.md`: §6.3 (browser tokens), §7.2, §7.4, §9.3, §12, §13
- `architecture/docs/decisions/0019`, `0010`, `0013`
- Ask's OpenAPI document and README (Project 3); Auth's `docs/client-integration.md`
- `profile/` design system (fonts, colours, light/dark) so the two sites feel related

## Prerequisites

Project 3 deployed; the `ask` client registered in Auth. Privacy notice on the main site covers Ask (Project 5).

## Build

1. **Public pages rendered on request** (ADR 0013): home (ask box with Public question / Private conversation,
   a "Work with me" entry, answered questions, newest/most liked), topic pages, answer pages (`/q/{id}`) with
   follow-ups, share buttons, preview images and QAPage structured data, sitemap, RSS of answers, all read from
   the Ask API per request; a `503` error page when the API cannot be reached. Answer Markdown is rendered with
   raw HTML off. A question about a post shows a chip with the post's title linking to
   `sayedstack.com/blog/p/{id}`.
2. **Islands**: ask form (public/private, anonymous or signed in, honeypot, optional nickname for private);
   **work form** at `/work` (purpose hiring/freelance, optional name, company, link and a way to reach you,
   with a line on how it is stored); **thread page** `/t#<key>` for anonymous askers and `/t/{id}` for members:
   the conversation as a message thread, reply box, checks for new messages while open, delete; the return
   link shown once after asking with a copy button and a clear "keep this link" note; sign-in (PKCE, token in
   memory, silent refresh, Web Locks), claiming threads by key, likes, My threads, answered dot, account links
   (export/delete through Auth). The return key is read from the fragment and sent in `X-Ask-Key`; it never
   goes into a query string, a log or analytics.
3. **Look**: light/dark, mobile first, Arabic and English text rendering correctly (RTL where needed).
4. **Ops**: Astro Node server image (non-root, read-only filesystem), health route, CSP, Traefik labels, CI,
   deployed through `stackctl`.
5. **Tests**: Playwright for asking anonymously, a private conversation through the return link (reply and
   new message), the work form, signed-in like and My threads, and a post chip, against a mocked API.

## Not doing

Comments, chat, member profiles.

## Done when

Deployed at `ask.sayedstack.com`; an anonymous and a signed-in question both go from asked to answered and are
readable as described in design §7.2; an anonymous private conversation and a work conversation go back and
forth through the return link; a question about a post shows its post; the answer page has a working share
preview.

## Could cut if over time

RSS, preview images (fall back to one default image), follow-up UI, claiming threads.

## Open items for this conversation

Framework (Astro server + islands recommended, to match the site and ADR 0013), layout and copy.
