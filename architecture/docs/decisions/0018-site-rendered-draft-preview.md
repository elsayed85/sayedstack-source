# ADR 0018: The dashboard previews drafts as the site renders them

Status: accepted (2026-12-06) · Changes Content (Project 2), the site (Project 5) and the dashboard (Project 4);
supersedes the "no live MDX component preview" line of design §15 and the Markdown-only preview of the Project 4
brief

## Context
The dashboard's first preview rendered MDX in the browser with its own small renderer: headings, code and the
site's components as labelled boxes. It shows the structure but not the post. Sayed asked to see a post while
writing it exactly as readers will: the site's layout, fonts, code highlighting, components, the series box and
right-to-left Arabic.

Only the site can render a post the way the site does. The site renders on request from Content's public API
(ADR 0013) and can only read published posts. The dashboard is on another origin, and the site refuses to be
framed (`frame-ancestors 'none'`, `X-Frame-Options: DENY` from the site and from Traefik's `security-headers`).

## Decision
- **Content keeps previews.** `POST /content/v1/admin/previews` takes `{"post_id": <uuid or null>, "post":
  <the same body as creating a post>}` and answers `201 {"id", "expires_at"}`.
  `PUT /content/v1/admin/previews/{id}` replaces it and answers the same, or `404 preview-not-found` once it
  has expired. Both need `content:admin`. The id is 32 random bytes (`secrets.token_urlsafe`), so knowing it
  is the permission to read it. A preview expires two hours after its last write. Each new preview deletes
  the expired ones.
- **The public read** is `GET /content/v1/previews/{id}`. It answers the same shape as a published post
  (`PublicPostDetailOut`), so the site maps it with the code it already has. It sends `Cache-Control: no-store`
  and `X-Robots-Tag: noindex`, and the post's `seo.noindex` is always true. Content runs no publishing rules on
  a preview: it is half-written by nature, and the site's MDX parser stays the authority (ADR 0011).
  - The date and author are the saved post's when `post_id` names a published post, otherwise the
    preview's author and its last write.
  - Topics are named in the post's language. A series shows its published parts with the draft placed at its
    position. Related posts and translations are empty.
- **The site renders `/preview/{id}`** with its real post page (`BlogPostPage`), in the post's language, with
  `noindex`, `Cache-Control: no-store`, and `Disallow: /preview/` in `robots.txt`. A body the parser refuses
  shows its problems instead of the post.
- **Framing is allowed on `/preview/` only, and only by the dashboard.** The site sends
  `frame-ancestors https://dashboard.sayedstack.com` and no `X-Frame-Options` on those paths. A second Traefik
  router for `PathPrefix(/preview/)` uses its own headers middleware: `security-headers` without `frameDeny`.
  Every other path keeps `frame-ancestors 'none'` and `DENY`.
- **The preview updates in place.** After each change saves to the preview (debounced), the dashboard posts a
  `sayedstack:preview-refresh` message into the frame. The page accepts it only from its parent window (which
  only the dashboard can be) and reloads itself, keeping its scroll position. A full reload, not a swap of the
  page's content, because the site's charts, diagrams and code tabs start once per page load.
- **The dashboard keeps its own renderer** as "Quick" mode: it needs no network, and it is the fallback when
  the site or Content is unreachable. "Site" is the default. The editor opens in Split view on wide screens.

## Alternatives
- **Render the draft in the dashboard with the site's components:** the site's components are Astro, and its
  MDX pipeline runs on the server. Porting them to React means two renderers that drift apart.
- **The site renders a body the dashboard POSTs to it:** it needs the site to verify Auth's tokens, and a page
  built from a request body is easy to abuse for content spoofing on `sayedstack.com`.
- **Preview the saved draft only:** drafts autosave, but published posts don't (ADR 0016), so editing a live
  post would show the old version.
- **A signed preview token instead of stored previews:** it still needs the draft's content somewhere, and it
  needs a new secret shared by Content and the site.

## Consequences
- Content gets a `post_previews` table and three routes. The routes appear in Content's route-security matrix:
  two admin, one public.
- The site gets a page, a client call, header rules per path, and a router in its compose labels.
- The dashboard's CSP gains `frame-src https://sayedstack.com`.
- A preview link is a capability. Anyone holding it can read that draft until it expires, as with an unlisted
  link. Previews are never listed, indexed or cached.
