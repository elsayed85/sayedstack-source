import assert from 'node:assert/strict';
import test from 'node:test';
import { FIXTURE_PREVIEW_ID, handle } from './fixtures/content-api/api.ts';
import { createContentClient } from '../src/lib/content/client.ts';
import { isPreviewId, loadPreview } from '../src/lib/content/preview.ts';

const requested: string[] = [];
const client = createContentClient({
  baseUrl: 'http://fixture.test/content/v1',
  fetch: async (input) => {
    requested.push(String(input));
    const { status, body } = handle('GET', new URL(String(input)));
    return new Response(JSON.stringify(body), { status });
  },
});

function seedPreview(id: string, post: Record<string, unknown>) {
  handle('POST', new URL(`http://fixture.test/__fixture/previews/${id}`), {
    id: '0193a000-0000-7000-8000-00000000aaaa',
    kind: 'article',
    lang: 'en',
    slug: 'draft',
    title: 'A draft',
    description: '',
    body: 'Some text.',
    topics: [],
    readingMinutes: 1,
    publishedAt: '2026-12-06T12:00:00Z',
    ...post,
  });
}

test('a preview is the site post page in the post language, never indexed', async () => {
  const page = await loadPreview(client, FIXTURE_PREVIEW_ID);
  assert.ok(page);
  assert.equal(page.lang, 'en');
  assert.equal(page.route.type, 'post');
  assert.match(page.route.post.title, /draft/i);
  assert.equal(page.route.post.seo.noindex, true);
  assert.equal(page.route.fallback, false);
  assert.deepEqual(page.route.alternates, {});
  assert.ok('body' in page && page.body.prepared.nodes.length > 0);
});

test('an Arabic draft renders in the Arabic interface', async () => {
  const id = 'arabic-preview-0000000000000000000000000';
  seedPreview(id, { lang: 'ar', title: 'مسودة' });
  const page = await loadPreview(client, id);
  assert.equal(page?.lang, 'ar');
});

test('a body the parser refuses shows its problems instead of failing the page', async () => {
  const id = 'refused-preview-000000000000000000000000';
  seedPreview(id, { body: 'Hello {name}' });
  const page = await loadPreview(client, id);
  assert.ok(page && 'refused' in page);
  assert.match(page.refused.join(' '), /data/);
});

test('the preview body never shares a cache entry with the live post', async () => {
  const page = await loadPreview(client, FIXTURE_PREVIEW_ID);
  assert.ok(page && 'body' in page);
  assert.ok(page.body.cacheKey.startsWith(`preview:${FIXTURE_PREVIEW_ID}:`));
});

test('an unknown or expired preview is not found', async () => {
  assert.equal(await loadPreview(client, 'x'.repeat(43)), null);
});

test('a malformed id never reaches Content', async () => {
  requested.length = 0;
  for (const id of ['', 'short', 'has/slash-000000000000000000000000000', 'a'.repeat(101)]) {
    assert.equal(isPreviewId(id), false);
    assert.equal(await loadPreview(client, id), null);
  }
  assert.deepEqual(requested, []);
});
