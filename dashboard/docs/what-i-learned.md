# What I learned building the dashboard

Notes from building the dashboard (v1), to turn into a post. Each point happened in this build; none is general
advice.

## Reordering a series needed an API change, not a smarter client

The first plan reordered a series with one `PUT` per post. Positions are unique per series and language, and
PostgreSQL checks that constraint row by row, so swapping parts 1 and 2 collides unless one post first moves to
a temporary position. A failure halfway would leave an order nobody chose. ADR 0017 added one call that takes the
whole order and renumbers inside one transaction: park every position far away, then write the final ones.

## Two files, one name

`preview.tsx` (the MDX renderer) and `Preview.tsx` (the component that shows it) are different files on Linux
and the same file on macOS. Writing the second silently replaced the first, and the renderer's tests failed with
`renderPreview is not a function`. The renderer is now `renderMdx.tsx`. CI on Linux would never have noticed.

## The "unsaved changes" guard blocked the editor itself

A new draft gets its address (`/content/posts/<id>`) on its first autosave. The guard that asks before leaving
with unsaved edits saw a navigation while the form was still dirty, because the save's state had not rendered
yet, and blocked it. Navigations the page makes itself (after creating, deleting or starting a translation) now
carry `{ unguarded: true }` in their state, and the guard lets those through.

## Autosave compares what it sent, not what came back

An autosave loop is easy: the server returns a post, the form resets from it, the values differ slightly, and
another save starts. The draft stores a fingerprint of the values it sent and calls the form clean when the
current values match that fingerprint. A save that failed is remembered too, so the same values are not sent
again until something changes.

## jsdom and Node disagree about files

Uploads worked in the browser but failed in tests with `Premature close`. jsdom's `File` inside a `FormData`
reached Node's `fetch` (which MSW intercepts), and Node refused it. The test setup now uses Node's `File` and
`FormData`, but keeps jsdom's `Blob`: user-event's clipboard reads blobs with jsdom's `FileReader`, which refuses
Node's.

## A test that passed before the fix

Reordering a series gives each moved post a new revision. If the editor then opened a post from a stale cache,
saving would show a false "changed somewhere else" conflict. The test for it passed at once, because the
reorder's answer was already merged into the cached post details. Removing that merge made it fail, so the test
stays as a guard.

## Headers set twice

The plan asked for `Referrer-Policy: no-referrer`. Traefik's shared `security-headers` middleware sets
`strict-origin-when-cross-origin` and overwrites what nginx sends, so the nginx header would never arrive. A
`<meta name="referrer" content="no-referrer">` in `index.html` applies whatever the proxy does.

## A fresh review found a save loop the tests never saw

A second reviewer, given only the code, found that leaving a draft within 1.5 s of typing sent 177 saves in
3 seconds and never left the page. The guard's effect depended on the `flush` callback, which was a new
function on every render. Each save re-rendered the page ("Saving…", "Saved"), which cancelled the pending
flush and started another. The fix runs the flush once per blocked navigation and reads the latest callbacks
from a ref. The tests had covered leaving a published post, which never saves, and never a dirty draft.

The same review found that a second "New note" from the command palette reused the editor that had just
created the first note, so typing renamed that note. The editor now remembers the router's key for the page it
was on, not only its address.

## The preview is the site, not a copy of it

The first preview was a small MDX renderer in the dashboard. It showed structure but not the post: no fonts, no
highlighting, no real components, no right-to-left layout. Rebuilding the site's Astro components in React would
mean two renderers that drift. ADR 0018 lets the site render the draft instead: Content keeps it under a random
id, and the site's real post page renders `/preview/{id}` inside a frame. Only that path may be framed, and only
by the dashboard.

## Swapping the page's content broke its diagrams

The first plan for live updates fetched the page again and swapped its `<main>`, to keep the scroll position.
The site's charts, diagrams and code tabs set themselves up once per page load, so swapped-in blocks would sit
dead. The page reloads itself instead. Browsers keep the old page on screen until the new one paints and restore
the scroll position, so it looks the same as a swap.

## A desktop page shrunk to a third is not a preview

Rendering the site at 1280 px and scaling it into a 400 px column looked clever and was unreadable. "Fit", the
default, gives the frame the column's real width. The site is responsive, so that is what a reader at that
width sees. Desktop and Phone remain as exact widths.

## The first render guessed the screen size

Mantine's `useMediaQuery` returns its initial value on the first render and reads the real one in an effect.
With Split as the default, that first render on a narrow screen thought it was wide and created a preview that
nobody would see. Reading the media query during the first render fixed it, and the existing editor tests caught
it: they suddenly saw a `POST /previews` they did not expect.

## Tests shared localStorage

The quick-mode test chose "Quick", which is remembered in localStorage, and the next tests found no frame. The
test setup cleared sessionStorage after each test but not localStorage. Now it clears both.
