import assert from 'node:assert/strict';
import test from 'node:test';
import { handle } from './fixtures/content-api/api.ts';
import { toPostSummary, type ApiPost } from '../src/lib/content/mapping.ts';
import { matchPosts, searchEntries, type PostSearchEntry } from '../src/lib/post-search.ts';

const posts = (lang: string) =>
  (
    handle('GET', new URL(`http://fixture/content/v1/posts?lang=${lang}&limit=100`)).body as {
      items: ApiPost[];
    }
  ).items.map((post) => toPostSummary(post));

const entry = (overrides: Partial<PostSearchEntry>): PostSearchEntry => ({
  title: 'Title',
  description: 'Description',
  path: '/blog/x/',
  kind: 'article',
  terms: [],
  date: '2026-11-01',
  ...overrides,
});

test('search entries carry only what the dialog shows and skip noindex posts', () => {
  const summaries = posts('en');
  const entries = searchEntries(summaries);
  assert.ok(entries.length > 0);
  assert.equal(entries.length, summaries.filter((post) => !post.seo.noindex).length);
  const first = entries.find((item) => item.path === '/blog/agent-boundaries/');
  assert.ok(first);
  assert.deepEqual(Object.keys(first).sort(), [
    'date',
    'description',
    'kind',
    'path',
    'terms',
    'title',
  ]);
  assert.ok(first.terms.includes('AI agents'));
  assert.match(first.date, /^\d{4}-\d{2}-\d{2}$/);
});

test('every query word must match; title matches rank first', () => {
  const entries = [
    entry({ path: '/a/', title: 'Retry with jitter', description: 'Backoff for agents' }),
    entry({ path: '/b/', title: 'Agents in production', description: 'Retry budgets' }),
    entry({ path: '/c/', title: 'Unrelated', description: 'Nothing here' }),
  ];
  assert.deepEqual(
    matchPosts(entries, 'retry').map((item) => item.path),
    ['/a/', '/b/'],
  );
  assert.deepEqual(
    matchPosts(entries, 'agents').map((item) => item.path),
    ['/b/', '/a/'],
  );
  assert.deepEqual(matchPosts(entries, 'retry zebra'), []);
});

test('matching ignores case and accents, and terms count', () => {
  const entries = [
    entry({ path: '/de/', title: 'Agenten-Grenzen', terms: ['Évaluation'] }),
    entry({ path: '/ar/', title: 'حدود الوكلاء' }),
  ];
  assert.deepEqual(
    matchPosts(entries, 'GRENZEN').map((item) => item.path),
    ['/de/'],
  );
  assert.deepEqual(
    matchPosts(entries, 'evaluation').map((item) => item.path),
    ['/de/'],
  );
  assert.deepEqual(
    matchPosts(entries, 'الوكلاء').map((item) => item.path),
    ['/ar/'],
  );
});

test('an empty query lists everything, newest first', () => {
  const entries = [
    entry({ path: '/old/', date: '2026-01-01' }),
    entry({ path: '/new/', date: '2026-11-01' }),
  ];
  assert.deepEqual(
    matchPosts(entries, '  ').map((item) => item.path),
    ['/new/', '/old/'],
  );
});
