# ADR 0017: A series' order is set in one call

Status: accepted (2026-12-06) · Adds to Content's admin API (Project 2) for the dashboard (Project 4)

## Context
A series is an ordered collection of posts that readers go through in order, for example a series on MCP
(ADR 0011). Each post stores its series and its position, and positions are unique per series and language.

The dashboard has to show a series' posts, drafts included, and let the admin reorder them. Content's admin
API could do neither:

- The admin post list could not filter by series, and its summaries did not say which series a post is in.
  The only way to find a series' drafts was to load every post's detail.
- Reordering meant one `PUT` per post. PostgreSQL checks the non-deferrable unique constraint on every row,
  so swapping two posts collides unless each one first moves to a temporary position. A failure halfway
  would leave the series in an order nobody chose.

## Decision
- **Admin summaries carry `series` and `translation_key`**, and `GET /content/v1/admin/posts` accepts
  `series_id`. These are additive changes.
- **`PUT /content/v1/admin/series/{term_id}/order`** takes `{"lang": "en", "post_ids": [...]}` and gives the
  posts positions 1..n in that order, in one transaction. `post_ids` must list exactly the posts of that
  series in that language, each once, or the call answers `422 series-order-mismatch` and changes nothing.
  Each post whose position changes gets a new revision. The answer is the series' summaries in the new order.
- Each language keeps its own order, because positions are unique per series and language already.

## Alternatives
- **Reorder from the dashboard with one `PUT` per post**: no API change, but N requests through temporary
  positions, and it can't be atomic.
- **A deferrable unique constraint**: lets one `UPDATE` swap positions, but it is a migration on the posts
  table for one screen. The two-step renumbering inside the transaction does the same without one.

## Consequences
- Content's OpenAPI document grows by one route and three fields. The site ignores the fields.
- The route is checked by Content's route security matrix like every admin route.
