import assert from 'node:assert/strict';
import test from 'node:test';
import { handle } from './fixtures/content-api/api.ts';
import { ContentUnavailableError, createContentClient } from '../src/lib/content/client.ts';

const base = 'http://fixture.test/content/v1';

const fixtureFetch: typeof fetch = async (input) => {
  const { status, body } = handle('GET', new URL(String(input)));
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });
};

test('lists, reads and pages through posts', async () => {
  const client = createContentClient({ baseUrl: base, fetch: fixtureFetch });
  const first = await client.listPosts({ lang: 'en', limit: 2 });
  assert.equal(first.items.length, 2);
  assert.ok(first.nextCursor);
  const all = await client.allPosts({ lang: 'en' }, 2);
  assert.equal(all.length, 6);
  assert.equal(new Set(all.map((post) => post.id)).size, 6);
  const post = await client.getPost('en', 'agent-boundaries');
  assert.equal(post?.slug, 'agent-boundaries');
  assert.equal(await client.getPost('en', 'missing'), null);
  assert.equal((await client.listTopics('en')).length, 3);
  assert.equal((await client.getSeries('en', 'agents-in-production'))?.parts.length, 2);
  assert.equal(await client.getSeries('en', 'missing'), null);
});

test('sends filters as query parameters and encodes path segments', async () => {
  const seen: string[] = [];
  const client = createContentClient({
    baseUrl: `${base}/`,
    fetch: async (input, init) => {
      seen.push(String(input));
      return fixtureFetch(input, init);
    },
  });
  await client.listPosts({ lang: 'de', kind: 'note', topic: 'ai-agents', fields: 'full' });
  await client.getPost('en', 'a b/c');
  assert.equal(
    seen[0],
    'http://fixture.test/content/v1/posts?lang=de&kind=note&topic=ai-agents&fields=full',
  );
  assert.equal(seen[1], 'http://fixture.test/content/v1/posts/en/a%20b%2Fc');
});

test('network errors, timeouts, 429 and 5xx mean Content is unavailable', async () => {
  for (const failing of [
    async () => {
      throw new TypeError('fetch failed');
    },
    async () => new Response('{}', { status: 503 }),
    async () => new Response('{}', { status: 429 }),
    async (_input: unknown, init?: RequestInit) =>
      new Promise<Response>((_, reject) =>
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)),
      ),
  ]) {
    const client = createContentClient({
      baseUrl: base,
      fetch: failing as typeof fetch,
      timeoutMs: 20,
    });
    await assert.rejects(client.listTopics('en'), ContentUnavailableError);
  }
});

test('retries a dropped connection once', async () => {
  let calls = 0;
  const client = createContentClient({
    baseUrl: base,
    fetch: async (input, init) => {
      calls++;
      if (calls === 1) throw new TypeError('fetch failed');
      return fixtureFetch(input, init);
    },
  });
  assert.equal((await client.listTopics('en')).length, 3);
  assert.equal(calls, 2);
});

test('other client errors are bugs, not outages', async () => {
  const client = createContentClient({
    baseUrl: base,
    fetch: async () => new Response('{"title":"Validation failed"}', { status: 422 }),
  });
  await assert.rejects(client.listTopics('en'), (error: Error) => {
    assert.ok(!(error instanceof ContentUnavailableError));
    assert.match(error.message, /422/);
    return true;
  });
});

test('errors about a draft preview never carry its id, which is the permission to read it', async () => {
  const id = 'secret-preview-id-000000000000000000000000';
  const answers: Array<() => Promise<Response>> = [
    async () => new Response('{}', { status: 503 }),
    async () => new Response('{}', { status: 418 }),
    async () => {
      throw new TypeError('socket closed');
    },
  ];
  for (const answer of answers) {
    const client = createContentClient({ baseUrl: base, fetch: answer });
    const error = await client.getPreview(id).then(
      () => assert.fail('expected an error'),
      (e: Error) => e,
    );
    assert.doesNotMatch(error.message, new RegExp(id));
    assert.match(error.message, /\/previews\/\{id\}/);
  }
});
