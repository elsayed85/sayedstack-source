// SEO rules for request-rendered blog pages; scripts/check-seo.mjs covers the prerendered ones. Needs a
// build with PUBLIC_SITE_URL (as `make verify` and CI do).
import { expect, test, type APIRequestContext } from '@playwright/test';

const head = async (request: APIRequestContext, path: string) => {
  const response = await request.get(path, { maxRedirects: 0 });
  expect(response.status(), path).toBe(200);
  const html = (await response.text()).split('</head>')[0]!;
  const attr = (pattern: RegExp) => pattern.exec(html)?.[1];
  const alternates = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)]
    .map(([, lang, href]) => `${lang}=${href}`)
    .sort();
  return {
    canonical: attr(/<link rel="canonical" href="([^"]+)"/),
    ogUrl: attr(/<meta property="og:url" content="([^"]+)"/),
    robots: attr(/<meta name="robots" content="([^"]+)"/),
    alternates,
  };
};

test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'Server output does not depend on the device');

test('listings and posts have a self canonical shared with Open Graph', async ({ request }) => {
  for (const path of [
    '/blog/',
    '/de/blog/',
    '/ar-gulf/blog/articles/',
    '/blog/topics/ai-agents/',
    '/blog/series/agents-in-production/',
    '/blog/agent-boundaries/',
    '/de/blog/agenten-grenzen/',
  ]) {
    const page = await head(request, path);
    expect(page.canonical, path).toBeTruthy();
    expect(new URL(page.canonical!).pathname, path).toBe(path);
    expect(page.ogUrl, path).toBe(page.canonical);
    expect(page.robots ?? '', path).not.toContain('noindex');
  }
});

test('translations link to each other with hreflang and an English x-default', async ({
  request,
}) => {
  const english = await head(request, '/blog/agent-boundaries/');
  const german = await head(request, '/de/blog/agenten-grenzen/');
  const arabic = await head(request, '/ar/blog/agent-boundaries-ar/');
  expect(english.alternates.length).toBe(4);
  expect(german.alternates).toEqual(english.alternates);
  expect(arabic.alternates).toEqual(english.alternates);
  expect(english.alternates).toContain(`x-default=${english.canonical}`);
});

test('a fallback page points its canonical at the English post and has no hreflang', async ({
  request,
}) => {
  const page = await head(request, '/de/blog/evaluating-agents/');
  expect(new URL(page.canonical!).pathname).toBe('/blog/evaluating-agents/');
  expect(page.alternates).toEqual([]);
});

test('page one of a listing has a single address', async ({ request }) => {
  const first = await request.get('/blog/?page=1', { maxRedirects: 0 });
  expect(first.status()).toBe(301);
  expect(first.headers().location).toBe('/blog/');
});

test('the blog sitemap lists canonical posts and listings, not fallback pages', async ({
  request,
}) => {
  const response = await request.get('/sitemap-blog.xml');
  expect(response.status()).toBe(200);
  const xml = await response.text();
  expect(xml).toContain('/blog/agent-boundaries/</loc>');
  expect(xml).toContain('/de/blog/agenten-grenzen/</loc>');
  expect(xml).toContain('/de/blog/talks/</loc>');
  expect(xml).not.toContain('/de/blog/evaluating-agents/</loc>');
  expect(xml).not.toContain('/blog/fixture-link/</loc>');
});
