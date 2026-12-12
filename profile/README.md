# Elsayed's portfolio

A multilingual portfolio built with Astro and a neo-brutalist design system. It has English, German, and Arabic routes, a LinkedIn-style experience page, a page for hiring teams with a downloadable résumé, and a technical blog whose posts come from the SayedStack Content API.

Most pages are prerendered. Blog pages (posts, listings by kind, topic and series, feeds, the blog sitemap and post search) render on each request from the Content API, so a post published in the dashboard shows on the next page load without a rebuild (architecture ADR 0013–0015). A small Node server (`server/server.mjs`) serves both.

## Run locally

```bash
make install
make run
```

Open `http://127.0.0.1:4321`. Without `CONTENT_API_URL`, the development server answers blog requests from the fixture posts in `tests/fixtures/content-api/`, so it works offline. To read the live API instead, run `CONTENT_API_URL=https://api.sayedstack.com/content/v1 make run`.

Run `make help` to see every shortcut. `make verify` runs checks, unit tests, formatting, and a production build in order. `make preview` builds and starts a preview with Pagefind search; the development server has no generated index. With `PUBLIC_SITE_URL` configured, run `make seo-check` to verify the prerendered canonicals, language alternates, and sitemap. You can change the ports with `make run PORT=4323` or `make preview PREVIEW_PORT=4324`.

To run the production server locally:

```bash
npm run fixture-api                     # fixture Content API on port 4330
npm run build
CONTENT_API_URL=http://127.0.0.1:4330/content/v1 npm start
```

`npm run test:e2e` runs Playwright against the built server and the fixture API (it starts both). Build with `PUBLIC_SITE_URL` set first, as CI does. `npm run api:types` regenerates `src/lib/content/api-types.ts` from `../content/openapi.json` when the Content API changes.

Node 26.14.0, the current LTS release, is pinned in `.nvmrc`. Make uses that nvm installation when present and otherwise uses the Node available on your `PATH`.

## Where to edit

| What                                            | File                                                   |
| ----------------------------------------------- | ------------------------------------------------------ |
| Name, email, social URLs, and résumé summary    | `src/data/identity.ts`                                 |
| Light and dark palettes                         | `src/data/theme.json`                                  |
| Cover art, portrait, and social image           | `src/data/brand.json` and `docs/BRAND.md`              |
| Reference build cards                           | `src/data/projects.ts`                                 |
| Career history                                  | `src/data/experience.ts`                               |
| Recruiter page copy                             | `src/i18n/recruiter.ts`                                |
| Search labels and categories                    | `src/i18n/search.ts`                                   |
| Blog browsing copy (kinds, topics, series)      | `src/i18n/browse.ts`                                   |
| Privacy notice                                  | `src/i18n/privacy.ts`                                  |
| Ask link label                                  | `src/i18n/ask.ts`                                      |
| Blog routes, Content client, English fallback   | `src/lib/content/`                                     |
| Safe rendering of post bodies                   | `src/lib/mdx/`                                         |
| Theme labels and saved preference               | `src/i18n/theme.ts`                                    |
| English, German, and Arabic site copy           | `src/i18n/index.ts`                                    |
| Language routes and SEO region tags             | `src/i18n/routing.ts`                                  |
| Translated project and experience copy          | `src/i18n/content.ts`                                  |
| Component styles, motion, and responsive layout | `src/styles/`                                          |
| Saved portrait and social preview               | `public/images/elsayed-avatar.jpg` and `public/og.png` |

Pages live in `src/views/`. Small route files in `src/pages/` render each view for `/` (English), `/de`, `/ar`, `/ar-gulf`, and `/ar-eg`. Shared elements live in `src/components/`. `src/scripts/site.ts` contains navigation, reveal, and blog filter interactions; `src/scripts/article-blocks.ts` loads the scripts for charts, diagrams, code tabs and videos only on posts that use them. Arabic pages set `dir="rtl"` at the document level and use Cairo; English and German use Space Grotesk, with JetBrains Mono for small technical labels.

The header search opens with ⌘K or Ctrl+K. Pagefind indexes the prerendered pages; posts come from `/search/posts.json`, which lists the posts a language's readers see, and are matched by title, description, topics and tags in the browser. Category filters and result icons come from Pagefind metadata. Empty blog pages and regional Arabic interface duplicates are excluded; Gulf and Egyptian visitors search the standard Arabic content index, with results routed back to their chosen site voice. The language and appearance controls share one header menu, while mobile places them in the navigation panel. System appearance is the default and follows OS changes; Light and Dark choices are saved locally. Both color modes are configured in `src/data/theme.json`.

Page navigation uses native cross-document view transitions where the browser supports them. The shared motion utility is `src/styles/page-transitions.css`: its three variables control timing and travel, and its named header and main targets can be extended for future pages. Reduced-motion visitors get a fade without movement; browsers without native support keep normal navigation. No client router is used, so page scripts still initialize on each navigation.

The `/recruiter/` route gives hiring teams the short version: career history, the SayedStack project with links to all eight public source components, contact details, and the current English PDF. Experience lives in `src/data/experience.ts` as companies with roles; durations are computed from `YYYY-MM` dates at build time. The résumé at `public/resume/elsayed-abdulrahman-resume.pdf` is generated from `src/data/current-cv.md`, a tracked copy of `sayedstack-source/CV.md`. After changing the public CV, sync that Markdown file and regenerate the PDF with `uv run --with reportlab python scripts/generate-resume.py`.

The old `/about` and `/work` pages were removed; `server/server.mjs` redirects them to the home page. The footer links to the privacy notice (`/privacy/`) and, once `PUBLIC_ASK_URL` is set, to Ask.

## Publish a blog post

Posts live in the Content service and are written in the dashboard: create the post, set its kind (article, note, snippet, talk or link), language, topics, tags, series and SEO fields, write the MDX body, and publish. It shows on the site on the next page load. Unpublishing or deleting works the same way.

- **Languages**: a post has one language (`en`, `de` or `ar`). Give translations the same translation key. German and Arabic readers see a post's own version where it exists, else the English one, marked "In English"; the English post then opens inside their language's interface with its canonical on the English URL (ADR 0015). `hreflang` links real translations only.
- **Bodies**: MDX without imports; the article components are provided. Bodies are parsed and rendered from the syntax tree; anything with `import`/`export` or a non-literal expression is refused (ADR 0013). See [the writing guide](docs/WRITING.md).
- **Slugs**: `articles`, `notes`, `snippets`, `talks`, `links`, `topics` and `series` are listing routes under `/blog/`, so a post cannot use them as its slug.

## Deploy

Copy `.env.example` to `.env` when you have a production domain. `PUBLIC_SITE_URL` can stay empty in local builds. Once set, it enables absolute canonical URLs, social preview images, language alternate links, the sitemap, and localized RSS feeds. `PUBLIC_ASK_URL` shows the Ask link once Ask is live. Optional search verification tokens can also go in `.env`. Follow [the search and discovery guide](docs/SEO.md) at launch.

The site deploys as a read-only, non-root Node container behind the shared SayedStack Traefik proxy, reading Content over the internal Docker network (`CONTENT_API_URL`). If Content is unreachable, blog pages answer `503` with a static page and `Retry-After`; the prerendered pages keep working. See [the production deployment guide](docs/DEPLOYMENT.md).

## Design and assets

The visual direction is inspired by [Mina Saad's website](https://www.mina-saad.com/) and the approved Paper studio draft. The article reading experience also draws on the clear metadata, diagrams, contents rail, and related content found on [Eqraatech](https://eqraatech.com/). This project's layout, components, controls, illustrations, and CSS are original. The site owns its Light, Dark, and System color modes.

[BRUT UI](https://github.com/Unal-Inanli/brut-ui) remains installed as a component source for future work. Its complete global stylesheet is intentionally not loaded: new BRUT components should be brought into the local design system selectively so they inherit the site's themes without adding unused CSS or external font requests.

The portrait is sourced from Elsayed's public GitHub profile. Replace it with an approved photo or custom portrait and update the shared path in [the brand config](src/data/brand.json). `npm run brand` regenerates saved article covers from the light palette in [the theme config](src/data/theme.json) and CSS color tokens for both modes. The [brand guide](docs/BRAND.md) describes the art direction and image workflow. The favicon and `og.png` were generated from the current portrait.

See [THIRD_PARTY.md](THIRD_PARTY.md) for icon, font, and article package sources.
