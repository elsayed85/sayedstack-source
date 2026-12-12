import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Prerendered pages. Blog pages render on request (ADR 0013); tests/e2e/seo.spec.ts checks those.
const dist = fileURLToPath(new URL('../dist/client/', import.meta.url));

function attributes(tag) {
  return Object.fromEntries(
    [...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]),
  );
}

function links(html) {
  const head = html.split('</head>')[0];
  return [...head.matchAll(/<link\b[^>]*>/g)].map(([tag]) => attributes(tag));
}

function metadata(html) {
  const head = html.split('</head>')[0];
  return [...head.matchAll(/<meta\b[^>]*>/g)].map(([tag]) => attributes(tag));
}

const files = (await readdir(dist, { recursive: true })).filter((file) => file.endsWith('.html'));
const pages = new Map();

for (const file of files) {
  const html = await readFile(join(dist, file), 'utf8');
  const pageLinks = links(html);
  assert(
    pageLinks.some((link) => link.rel === 'manifest' && link.href === '/site.webmanifest'),
    `${file} needs the web app manifest`,
  );
  assert(
    pageLinks.some((link) => link.rel === 'apple-touch-icon'),
    `${file} needs an Apple touch icon`,
  );
  const canonical = pageLinks.find((link) => link.rel === 'canonical')?.href;
  if (!canonical) {
    assert.match(html, /<meta name="robots" content="noindex/);
    continue;
  }

  const path = file === 'index.html' ? '/' : `/${file.replace(/\/index\.html$/, '/')}`;
  assert.equal(new URL(canonical).pathname, path, `${file} must have a self canonical URL`);
  const origin = new URL(canonical).origin;
  const meta = metadata(html);
  const ogUrl = meta.find((item) => item.property === 'og:url')?.content;
  const ogImage = meta.find((item) => item.property === 'og:image')?.content;
  const twitterImage = meta.find((item) => item.name === 'twitter:image')?.content;
  const ogImageWidth = meta.find((item) => item.property === 'og:image:width')?.content;
  const ogImageHeight = meta.find((item) => item.property === 'og:image:height')?.content;
  assert.equal(ogUrl, canonical, `${file} must share its canonical URL`);
  assert(ogImage && twitterImage, `${file} needs social preview images`);
  assert.equal(new URL(ogImage).origin, origin, `${file} has an off-site Open Graph image`);
  assert.equal(twitterImage, ogImage, `${file} has mismatched social preview images`);
  assert.equal(ogImageWidth, '1200', `${file} needs the Open Graph image width`);
  assert.equal(ogImageHeight, '630', `${file} needs the Open Graph image height`);
  const feed = pageLinks.find((link) => link.type === 'application/rss+xml')?.href;
  assert(feed && new URL(feed).origin === origin, `${file} needs an absolute RSS feed URL`);
  const alternates = pageLinks
    .filter((link) => link.rel === 'alternate' && link.hreflang)
    .map(({ hreflang, href }) => `${hreflang}=${href}`)
    .sort();
  assert(!alternates.some((item) => item.startsWith('ar-gulf=')), `${file} has an invalid tag`);
  assert(
    !alternates.length || alternates.some((item) => item.endsWith(`=${canonical}`)),
    `${file} is missing its own hreflang link`,
  );
  assert(!pages.has(canonical), `Duplicate canonical URL: ${canonical}`);
  pages.set(canonical, { file, alternates });
}

for (const { file, alternates } of pages.values()) {
  for (const alternate of alternates) {
    const [tag, href] = alternate.split('=');
    const target = pages.get(href);
    assert(target, `${file} points ${tag} to a missing page: ${href}`);
    assert.deepEqual(target.alternates, alternates, `${file} and ${target.file} must link back`);
  }
  if (alternates.length) {
    const english = alternates.find((item) => item.startsWith('en='))?.slice(3);
    if (english) {
      assert(alternates.includes(`x-default=${english}`), `${file} needs an English fallback`);
    } else {
      assert(!alternates.some((item) => item.startsWith('x-default=')));
    }
  }
}

const sitemapFiles = (await readdir(dist)).filter((file) => /^sitemap-\d+\.xml$/.test(file));
assert(sitemapFiles.length, 'Build with PUBLIC_SITE_URL before running the SEO check.');
const sitemapUrls = new Set();
for (const file of sitemapFiles) {
  const xml = await readFile(join(dist, file), 'utf8');
  for (const [, url] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) sitemapUrls.add(url);
}
assert.deepEqual(
  [...sitemapUrls].sort(),
  [...pages.keys()].sort(),
  'The sitemap must contain every canonical page and no noncanonical pages.',
);

const sitemapIndex = await readFile(join(dist, 'sitemap-index.xml'), 'utf8');
assert.match(
  sitemapIndex,
  /<loc>[^<]+\/sitemap-blog\.xml<\/loc>/,
  'The sitemap index must point to the request-rendered blog sitemap.',
);

console.log(
  `SEO checks passed: ${pages.size} canonical pages, reciprocal alternates, and sitemap.`,
);
