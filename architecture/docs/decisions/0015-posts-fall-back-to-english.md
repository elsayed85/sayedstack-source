# ADR 0015: Posts fall back to English in other languages

Status: accepted (2026-12-06) · Refines ADR 0011 and ADR 0014 for Project 5

## Context
A post has one language (`en`, `de` or `ar`), and posts that translate each other share a `translation_key`
(ADR 0011). The first build of the site listed only a language's own posts. `/de/blog/` showed German posts
only, and switching an English post to German led to the German listing. Most posts are written in English
first, and many will never be translated. So German and Arabic readers would see a nearly empty blog.

English is the default language. A reader who picks German should see the German version of a post where one
exists, and the English version otherwise.

Search engines treat a page whose menus are translated but whose main content is not as a duplicate of the
original, not as a translation.

## Decision
- **Fallback chain: the reader's language, then English.** A translation group (posts sharing a
  `translation_key`; a post without one is its own group) shows in a listing as its version in the reader's
  language, else its English version. A group with neither is not listed. The English blog lists English
  posts only.
- **Applies to every list**: listings (all, kind, topic), topic and series indexes and their counts, series
  parts and the previous/next part, feeds, post search and the listings in the sitemap.
- **A fallback post opens in the reader's interface.** `/de/blog/{english-slug}/` renders the English post
  inside the German site, the article marked `lang="en"`, with a one-line note that it is not translated yet.
  So the reader stays in their language, and the language switcher on an English post always has somewhere
  to go.
  - **SEO**: such a page's canonical is the English URL. It has no hreflang and is not in the sitemap.
  - `/de/blog/{english-slug}/` for a post that has a German version redirects (301) to the German URL.
  - Regional Arabic URLs redirect to `/ar/` as before.
- **hreflang links real translations only**, plus `x-default` to the English version. The language switcher
  goes to the real translation when there is one, else to the fallback page.
- **Listings paginate by page number** (`?page=2`), computed by the site. Each page is indexable with its own
  canonical. Cursors cannot page through a list merged from two languages.
- **The site merges.** Each listing request reads every published post (summaries, all languages) and merges
  on the site. Concurrent identical reads share one request; nothing is cached, so a publish still shows on
  the next load (ADR 0013). A post page reads the full list only when the post has a `translation_key`.

## Alternatives
- **Only real translations in each language** (the first build): German and Arabic readers see a nearly empty
  blog, and switching language on most posts goes nowhere.
- **Link fallback cards straight to the English URL**: no duplicate URLs, but the reader leaves their
  language at the first click, and the post's back link leads to the English blog.
- **Fallback pages without a canonical, or with `noindex`**: duplicates compete with the original; Google
  advises against combining `noindex` with a canonical.
- **Merge in Content** (`GET /posts?lang=de&fallback=en`): keeps cursor pagination and reads one page per
  request. Better at scale, but it changes Content's public contract while the blog is small.

## Consequences
- A listing costs one read of every published post. That is cheap for hundreds of posts. Past roughly a
  thousand, move the merge into Content (`fallback` on `GET /posts` and series, `translations` on the post
  detail). The site's merge sits behind one module, so only that module changes.
- Update (2026-12-06): Content adds `translations` (`[{lang, slug}]` of the other published posts in the
  group) to the post detail now, so a post page no longer reads the full list. `fallback` on lists stays a
  later change.
- Fallback pages are extra URLs that search engines will crawl and fold into the English page.
- Topic names are translated (term translations), so a fallback post's topics show in the reader's language.
