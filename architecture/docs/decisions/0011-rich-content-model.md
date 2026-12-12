# ADR 0011: Rich content model with kinds, topics, series and authors

Status: accepted (2026-12-06)

## Context
The blog will cover many subjects, and Sayed wants reading it to stay easy: browse by subject, follow multi-part
series, publish short things as well as long articles, use the site's rich MDX blocks, and get reading time
and related posts. Only Sayed writes in v1, but other authors may be invited later.

## Decision
- **One `posts` resource with a `kind`**: `article`, `note` (short, TIL-style), `snippet` (code-first),
  `talk` (event, date, slides/video links) and `link` (an external URL with commentary). Kinds share every
  common field; kind-specific fields are optional columns validated per kind. A new kind is an enum value, a
  validation rule and site templates; no new endpoints.
- **Every post has three parts**: *content* (title, description, MDX body), *cover* (image, alt text required
  when an image is set, credit, optional caption) and an **SEO section**: optional SEO title and meta
  description (falling back to title and description), social image (PNG or JPEG, 1200×630, with alt text),
  canonical URL (only for posts first published elsewhere), and `noindex`. Hreflang alternates come from
  `translation_key`. Content records image dimensions on upload so it can check the social image size.
- **SEO checks are part of the domain**: Content computes a checklist for each post (title and description
  lengths, social image present and 1200×630, cover alt text, slug shape, one H1-free body, translation links)
  and returns it to the dashboard. Problems that would break the site's build or its SEO check block
  publishing; the rest are warnings.
- **Topics** are a curated list owned by Content (slug, name and description per language). A post has one
  to three topics. Topics drive navigation ("everything about X") and related posts.
- **Tags** stay as free keywords (the site already uses them) for finer filtering. Topics are the browsing
  structure; tags are optional.
- **Series**: an ordered, named group of posts (slug, title and description per language). A post belongs to
  at most one series, at a position. Next and previous are derived, never stored.
- **Reader comforts in the API**: Content computes reading time on save and returns related posts (shared
  topics first, then tags, newest first). The site renders the table of contents from headings.
- **Rich MDX, with guard rails**: posts use the site's article components (`profile/docs/WRITING.md`). Content
  accepts only components on an allowlist and rejects `import` and `export` statements; the site maps
  component names to its own components. This keeps posts portable and stops a post from running arbitrary
  code on the site's server. Because MDX evaluates every `{...}` as JavaScript, an expression may hold only
  data (strings, numbers, booleans, null, arrays, objects, and `String.raw` templates for LaTeX), and event
  attributes and `javascript:` links are refused so nothing runs in readers' browsers either. (Since ADR 0013
  the site renders bodies from the parsed tree and never evaluates them; these rules still decide what it
  accepts.)
- **Authors from day one**: every post stores `author_sub` plus a display snapshot. Authorization lives in one
  policy object: in v1 `content:admin` may do everything. Inviting authors later means a new scope (for
  example `content:write`, own posts only) and a policy rule, not a schema change.

## Alternatives
- **A table per kind**: stronger typing, but every list, feed and search query becomes a union.
- **Tags only**: no curated structure; with many subjects, browsing becomes a tag cloud.
- **Series as a tag**: no ordering, no series page metadata.

## Consequences
- The site renders `kind`, `topics`, `series` and `readingMinutes` from the API on request (Project 5,
  ADR 0013).
- The dashboard manages topics and series as well as posts.
- When other authors arrive, Content also needs Auth deletion and export hooks for their data.
