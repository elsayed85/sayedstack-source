# Project 5: Site integration (Astro, existing `profile` repo)

Time box: 1 week · Repo: `~/sayedstack/profile` · Host: `sayedstack.com`

## Why

Readers meet the platform here: the blog renders from the Content service on each request, with kinds, topics, series and
reader comforts that keep many subjects easy to browse. Ask Sayed lives on its own site (ADR 0010); this site
links to it and hosts the privacy notice.

Revised 2026-12-06: Ask pages, member sign-in and the account page moved to the Ask site (Project 6). Later
the same day: the site renders content on request instead of rebuilding on publish (ADR 0013). Then: questions
about a post replace comments, with an inline ask box on post pages (ADR 0019, follow-up below).

## Read first

- `architecture/docs/system-design.md`: §7.1, §9.2, §12 (privacy notice), §13
- `architecture/docs/decisions/0013-sites-render-content-on-request.md`, `0010`, `0011`
- `profile/CLAUDE.md`, `profile/README.md`, `profile/docs/WRITING.md`, `profile/docs/DEPLOYMENT.md`
- `profile/src/content.config.ts`, `profile/.github/workflows/deploy.yml`, `profile/Dockerfile`
- Content's OpenAPI (Project 2)
- `AUDIENCE-GROWTH-PLAN.md` (why Ask Sayed exists)

## Prerequisites

Project 2 deployed.

From Sayed, for the privacy notice (no invented facts): data controller name and contact address, the Grafana
Cloud region that receives logs, and log retention. Backups keep deleted accounts for up to 8 weeks (design §12).

## Build

1. **Server mode**: Astro with the Node adapter. Pages that read the Content API (post pages, listings, feeds,
   sitemap entries for posts) render on each request; every other page stays prerendered. The image becomes a
   Node server (non-root, read-only filesystem, health route, memory limit) deployed through `stackctl`; the
   nginx image and its headers move into the server or Traefik. Keep local fixture posts so the site runs
   without the API in development and tests.
2. **Content API client and safe MDX rendering**: a typed client from Content's OpenAPI. Post bodies are
   parsed with the site's MDX parser; refuse any body whose tree has an ESM node, or an expression or attribute
   value that is not a literal (strings, numbers, booleans, null, arrays, objects, `String.raw` templates
   without `${}`). Read literal values from the syntax tree and render the tree with an allowlist that maps
   component names to the existing article components. **Never compile a stored body to JavaScript and run
   it.** Content checks the same rules on save (ADR 0011), but its checker approximates the parser; this one
   is authoritative. Cache rendered bodies in memory by post id and `revision`. If the API cannot be reached,
   answer `503` with a static error page and `Retry-After`.
3. **Rich browsing** (all locales' UI): listings per kind (articles, notes, snippets, talks, links), topic
   pages, series pages with ordered parts and next/previous on each post, related posts, reading time, table
   of contents; each post's SEO section feeds the existing meta tags (SEO title/description, social image,
   canonical, noindex). Existing `talks.ts` entries can move to the `talk` kind.
4. **Ask link**: a clear entry point to `ask.sayedstack.com` in the header or footer.
5. **Privacy notice** page per §12 (covering Ask, including IP processing for anonymous asking), in all locales.
6. **Tests**: unit tests for the API mapping (every kind, topics, series, SEO fields) and for the MDX renderer
   (refused ESM and expressions, literal props, unknown components); Playwright for a topic page and a series
   page against fixture content; the `503` page when the API is down.

## Follow-up: Ask on post pages (ADR 0019)

Built after Project 3 is deployed (the site is already live, so this is its own pull request to `profile`).
Read ADR 0019 and Ask's OpenAPI first.

1. **Questions under a post**: the post page asks Ask (`ASK_API_URL`, `http://ask:8000/ask/v1` on the Docker
   network) for answered public questions about the post's id and its translations' ids (Content's
   `translations[].id`), most liked first, up to 20, right after the Content call (which gives the ids),
   timeout 500 ms, no cache.
   Render them into the HTML: question, answer (Markdown with raw HTML off), likes, a link to the answer page
   on the Ask site; the first 5 open, the rest in a disclosure. If Ask fails or times out, leave the section
   out; never `503` because of Ask. Fallback pages show the English post's questions.
2. **Inline "Ask about this post"**: a small island under the questions posting to
   `api.sayedstack.com/ask/v1/threads` with the post's id: body with a length counter, public/private toggle,
   honeypot, anonymous only. After sending, show the return link (`ask.sayedstack.com/t#<key>`, shown once,
   with a copy button) and what happens next (public: shown once answered). Problems from Ask (limits,
   `post-not-found`) shown readably. CSP `connect-src` gains `https://api.sayedstack.com`. Design-system
   styling, all locales.
3. **`/blog/p/{id}`** (with locale prefixes): reads Content's `GET /posts/by-id/{id}` (which includes
   `translations` with ids) and answers `302` to the post's current URL in the reader's locale (the fallback
   rule of ADR 0015), or a "no longer published" page
   (`404`, `noindex`) linking to the blog. Every link from Ask to a post uses it.
4. **"Work with me"**: a quiet entry on the Recruiter view and in the footer to
   `ask.sayedstack.com/work`; no call to action on the home page (the portfolio does not sell).
5. **Privacy notice**: threads instead of questions, private conversations, the work contact field, retention
   (IP hashes 7 days, anonymous conversations idle 12 months), Telegram notifications without message text.
6. **Tests**: unit tests for the Ask client mapping and the translation-group ids; Playwright: a post with
   questions against a mocked Ask, the section absent when Ask is down, the inline box's success and limit
   states, `/blog/p/{id}` redirect and gone page.

## Not doing

Sign-in on this site, Ask pages (Project 6; the inline box and the post's questions are the only Ask parts here), comments, bookmarks, progress tracking, newsletter, a shared
page cache or CDN (add with a purge on change only when load needs it, ADR 0013).

## Done when

- Post pages and listings render from the API; a post published, edited or deleted in the dashboard changes
  on the next page load.
- Topic, series and kind listings work in every locale; the privacy notice is live.
- Existing checks (`make verify`, SEO check, Playwright) pass.

## Could cut if over time

Separate listings for the smaller kinds (one "notes and links" stream), German/Arabic copy for new pages
(English first, translated afterwards, following the existing repositioning practice).

## Open items for this conversation

Navigation for topics and series within the existing design system, translation wording.
