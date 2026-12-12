import assert from 'node:assert/strict';
import test from 'node:test';
import { handle } from './fixtures/content-api/api.ts';
import { createContentClient } from '../src/lib/content/client.ts';
import { loadBlogRoute } from '../src/lib/content/routes.ts';

const client = createContentClient({
  baseUrl: 'http://fixture.test/content/v1',
  fetch: async (input) => {
    const { status, body } = handle('GET', new URL(String(input)));
    return new Response(JSON.stringify(body), { status });
  },
});

test('stable post links follow current slugs and the reader language with temporary redirects', async () => {
  const id = '0193a000-0000-7000-8000-000000000001';
  assert.deepEqual(await loadBlogRoute(client, 'en', ['p', id]), {
    type: 'redirect',
    location: '/blog/agent-boundaries/',
    status: 302,
  });
  assert.deepEqual(await loadBlogRoute(client, 'de', ['p', id]), {
    type: 'redirect',
    location: '/de/blog/agenten-grenzen/',
    status: 302,
  });
  assert.deepEqual(await loadBlogRoute(client, 'ar-eg', ['p', id]), {
    type: 'redirect',
    location: '/ar/blog/agent-boundaries-ar/',
    status: 302,
  });
  assert.deepEqual(
    await loadBlogRoute(client, 'en', ['p', '0193a000-0000-7000-8000-ffffffffffff']),
    {
      type: 'postGone',
    },
  );
  assert.deepEqual(await loadBlogRoute(client, 'en', ['p', 'invalid']), { type: 'notFound' });
});

test('the blog index lists every kind with topic and series navigation', async () => {
  const route = await loadBlogRoute(client, 'en', []);
  assert.equal(route.type, 'listing');
  assert.ok(route.type === 'listing');
  assert.equal(route.listing, 'all');
  assert.equal(route.posts.length, 6);
  assert.deepEqual(
    route.topics.map((topic) => topic.slug),
    ['ai-agents', 'backend', 'evaluation'],
  );
  assert.deepEqual(
    route.series.map((series) => series.slug),
    ['agents-in-production'],
  );
});

test('kind listings work in every locale, falling back to English', async () => {
  const notes = await loadBlogRoute(client, 'en', ['notes']);
  assert.ok(notes.type === 'listing' && notes.listing === 'kind');
  assert.equal(notes.kind, 'note');
  assert.deepEqual(
    notes.posts.map((post) => post.slug),
    ['structured-outputs-note'],
  );
  const gulf = await loadBlogRoute(client, 'ar-gulf', ['articles']);
  assert.ok(gulf.type === 'listing');
  assert.deepEqual(
    gulf.posts.map((post) => `${post.lang}:${post.slug}:${post.path}:${post.fallback}`),
    [
      'en:evaluating-agents:/ar/blog/evaluating-agents/:true',
      'ar:agent-boundaries-ar:/ar/blog/agent-boundaries-ar/:false',
    ],
  );
  const talks = await loadBlogRoute(client, 'de', ['talks']);
  assert.ok(talks.type === 'listing');
  assert.equal(talks.posts.length, 1, 'the English talk shows in German');
  assert.equal(talks.posts[0]?.canonicalPath, `/blog/${talks.posts[0]?.slug}/`);
});

test('a fallback card shows its topics in the reader language', async () => {
  const route = await loadBlogRoute(client, 'de', ['articles']);
  assert.ok(route.type === 'listing');
  const fallback = route.posts.find((post) => post.slug === 'evaluating-agents');
  assert.deepEqual(fallback?.topics, [
    { slug: 'evaluation', name: 'Evaluierung', path: '/de/blog/topics/evaluation/' },
  ]);
});

test('topic pages list the topic posts; unknown topics are not found', async () => {
  const topics = await loadBlogRoute(client, 'de', ['topics']);
  assert.ok(topics.type === 'topics');
  const agents = topics.topics.find((topic) => topic.slug === 'ai-agents');
  assert.equal(agents?.name, 'KI-Agenten');
  assert.equal(agents?.postCount, 2, 'counts the German post and the English fallback once each');
  const topic = await loadBlogRoute(client, 'en', ['topics', 'evaluation']);
  assert.ok(topic.type === 'listing' && topic.listing === 'topic');
  assert.equal(topic.topic.name, 'Evaluation');
  assert.deepEqual(
    topic.posts.map((post) => post.slug),
    ['evaluating-agents', 'agent-boundaries', 'fixture-link'],
  );
  assert.deepEqual(await loadBlogRoute(client, 'en', ['topics', 'missing']), { type: 'notFound' });
});

test('series pages list ordered parts, translations swapped in', async () => {
  const index = await loadBlogRoute(client, 'ar-eg', ['series']);
  assert.ok(index.type === 'seriesIndex');
  assert.equal(index.series[0]?.path, '/ar-eg/blog/series/agents-in-production/');
  assert.equal(index.series[0]?.postCount, 2);
  const series = await loadBlogRoute(client, 'en', ['series', 'agents-in-production']);
  assert.ok(series.type === 'series');
  assert.deepEqual(
    series.series.parts.map((part) => part.slug),
    ['agent-boundaries', 'evaluating-agents'],
  );
  const german = await loadBlogRoute(client, 'de', ['series', 'agents-in-production']);
  assert.ok(german.type === 'series');
  assert.equal(german.series.name, 'Agenten in Produktion');
  assert.deepEqual(
    german.series.parts.map((part) => part.path),
    ['/de/blog/agenten-grenzen/', '/de/blog/evaluating-agents/'],
  );
  assert.deepEqual(await loadBlogRoute(client, 'en', ['series', 'missing']), {
    type: 'notFound',
  });
});

test('a post page carries real translations for hreflang and fallbacks for the switcher', async () => {
  const route = await loadBlogRoute(client, 'en', ['agent-boundaries']);
  assert.ok(route.type === 'post');
  assert.equal(route.post.title, 'Fixture: tool boundaries for agents');
  assert.equal(route.fallback, false);
  assert.deepEqual(route.alternates, {
    en: '/blog/agent-boundaries/',
    de: '/de/blog/agenten-grenzen/',
    ar: '/ar/blog/agent-boundaries-ar/',
  });
  const single = await loadBlogRoute(client, 'en', ['evaluating-agents']);
  assert.ok(single.type === 'post');
  assert.deepEqual(single.alternates, {});
  assert.deepEqual(single.switchPaths, {
    en: '/blog/evaluating-agents/',
    de: '/de/blog/evaluating-agents/',
    ar: '/ar/blog/evaluating-agents/',
  });
});

test('an untranslated post opens in the reader language with its English canonical', async () => {
  const route = await loadBlogRoute(client, 'de', ['evaluating-agents']);
  assert.ok(route.type === 'post');
  assert.equal(route.fallback, true);
  assert.equal(route.post.lang, 'en');
  assert.equal(route.post.canonicalPath, '/blog/evaluating-agents/');
  assert.deepEqual(route.alternates, {});
});

test('a German address for a translated English post redirects to the translation', async () => {
  assert.deepEqual(await loadBlogRoute(client, 'de', ['agent-boundaries']), {
    type: 'redirect',
    location: '/de/blog/agenten-grenzen/',
  });
});

test('series navigation on a German post continues into the English fallback', async () => {
  const route = await loadBlogRoute(client, 'de', ['agenten-grenzen']);
  assert.ok(route.type === 'post');
  assert.equal(route.post.series?.total, 2);
  assert.equal(route.post.series?.position, 1);
  assert.deepEqual(route.post.series?.next, {
    title: 'Fixture: evaluating agents',
    path: '/de/blog/evaluating-agents/',
  });
  const back = await loadBlogRoute(client, 'de', ['evaluating-agents']);
  assert.ok(back.type === 'post');
  assert.deepEqual(back.post.series?.previous, {
    title: 'Fixture: Grenzen für Agenten',
    path: '/de/blog/agenten-grenzen/',
  });
});

test('regional Arabic post links redirect to the shared Arabic address', async () => {
  assert.deepEqual(await loadBlogRoute(client, 'ar-gulf', ['agent-boundaries-ar']), {
    type: 'redirect',
    location: '/ar/blog/agent-boundaries-ar/',
  });
  assert.deepEqual(await loadBlogRoute(client, 'ar-eg', ['evaluating-agents']), {
    type: 'redirect',
    location: '/ar/blog/evaluating-agents/',
  });
});

test('unknown posts and deeper paths are not found', async () => {
  assert.deepEqual(await loadBlogRoute(client, 'en', ['missing']), { type: 'notFound' });
  assert.deepEqual(await loadBlogRoute(client, 'de', ['missing']), { type: 'notFound' });
  assert.deepEqual(await loadBlogRoute(client, 'en', ['agenten-grenzen']), { type: 'notFound' });
  assert.deepEqual(await loadBlogRoute(client, 'en', ['a', 'b']), { type: 'notFound' });
  assert.deepEqual(await loadBlogRoute(client, 'en', ['topics', 'a', 'b']), { type: 'notFound' });
});

test('listings page by number; pages past the end are not found', async () => {
  const first = await loadBlogRoute(client, 'en', [], { pageSize: 4 });
  assert.ok(first.type === 'listing');
  assert.equal(first.posts.length, 4);
  assert.equal(first.page, 1);
  assert.equal(first.totalPages, 2);
  const second = await loadBlogRoute(client, 'en', [], { pageSize: 4, page: 2 });
  assert.ok(second.type === 'listing');
  assert.equal(second.posts.length, 2);
  assert.deepEqual(await loadBlogRoute(client, 'en', [], { pageSize: 4, page: 3 }), {
    type: 'notFound',
  });
  const empty = await loadBlogRoute(client, 'en', ['talks'], { page: 1 });
  assert.ok(empty.type === 'listing');
});
