import assert from 'node:assert/strict';
import test from 'node:test';
import { handle } from './fixtures/content-api/api.ts';
import { createContentClient } from '../src/lib/content/client.ts';
import { blogSitemapEntries, renderSitemap } from '../src/lib/content/sitemap.ts';

const client = createContentClient({
  baseUrl: 'http://fixture.test/content/v1',
  fetch: async (input) => {
    const { status, body } = handle('GET', new URL(String(input)));
    return new Response(JSON.stringify(body), { status });
  },
});

test('lists indexable posts with lastmod and non-empty listings in every locale', async () => {
  const entries = await blogSitemapEntries(client);
  const paths = entries.map((entry) => entry.path);
  assert.ok(paths.includes('/blog/agent-boundaries/'));
  assert.ok(paths.includes('/de/blog/agenten-grenzen/'));
  assert.ok(!paths.includes('/blog/fixture-link/'), 'noindex posts stay out');
  assert.equal(
    entries.find((entry) => entry.path === '/blog/agent-boundaries/')?.lastmod,
    '2026-11-28T09:00:00.000Z',
  );
  for (const path of [
    '/blog/',
    '/de/blog/',
    '/ar/blog/',
    '/ar-gulf/blog/',
    '/ar-eg/blog/',
    '/blog/notes/',
    '/blog/topics/',
    '/blog/topics/backend/',
    '/de/blog/topics/ai-agents/',
    '/blog/series/agents-in-production/',
    '/ar-eg/blog/articles/',
  ]) {
    assert.ok(paths.includes(path), path);
  }
  // Listings fall back to English (ADR 0015), so German lists the English talk and backend posts.
  assert.ok(paths.includes('/de/blog/talks/'));
  assert.ok(paths.includes('/de/blog/topics/backend/'));
  assert.ok(!paths.includes('/de/blog/evaluating-agents/'), 'fallback pages are not canonical');
  assert.equal(new Set(paths).size, paths.length);
});

test('renders an XML sitemap with absolute, escaped URLs', () => {
  const xml = renderSitemap('https://sayedstack.com', [
    { path: '/blog/a&b/', lastmod: '2026-01-01T00:00:00.000Z' },
    { path: '/blog/' },
  ]);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.match(
    xml,
    /<url><loc>https:\/\/sayedstack.com\/blog\/a&amp;b\/<\/loc><lastmod>2026-01-01T00:00:00.000Z<\/lastmod><\/url>/,
  );
  assert.match(xml, /<url><loc>https:\/\/sayedstack.com\/blog\/<\/loc><\/url>/);
});
