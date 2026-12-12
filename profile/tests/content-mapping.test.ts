import assert from 'node:assert/strict';
import test from 'node:test';
import { handle } from './fixtures/content-api/api.ts';
import {
  kindFromSegment,
  kindPath,
  kinds,
  postPath,
  seriesPath,
  toPost,
  toPostSummary,
  toSeries,
  toTerm,
  topicPath,
  type ApiPost,
  type ApiPostDetail,
} from '../src/lib/content/mapping.ts';

const get = (path: string) => {
  const response = handle('GET', new URL(path, 'http://fixture'));
  assert.equal(response.status, 200, path);
  return response.body as never;
};

test('every kind has a listing segment and maps back', () => {
  assert.deepEqual(kinds, ['article', 'note', 'snippet', 'talk', 'link']);
  for (const kind of kinds)
    assert.equal(kindFromSegment(kindPath('en', kind).split('/')[2]!), kind);
  assert.equal(kindPath('de', 'note'), '/de/blog/notes/');
  assert.equal(kindPath('ar-eg', 'talk'), '/ar-eg/blog/talks/');
  assert.equal(kindFromSegment('agent-boundaries'), undefined);
});

test('paths follow the site language prefixes', () => {
  assert.equal(postPath('en', 'a'), '/blog/a/');
  assert.equal(postPath('ar', 'a'), '/ar/blog/a/');
  assert.equal(topicPath('ar-gulf', 'ai-agents'), '/ar-gulf/blog/topics/ai-agents/');
  assert.equal(seriesPath('de', 'x'), '/de/blog/series/x/');
});

test('maps an article with topics, cover, series, related posts and SEO fields', () => {
  const post = toPost(get('/content/v1/posts/en/agent-boundaries') as ApiPostDetail);
  assert.equal(post.kind, 'article');
  assert.equal(post.lang, 'en');
  assert.equal(post.path, '/blog/agent-boundaries/');
  assert.equal(post.translationKey, 'agent-boundaries');
  assert.match(post.body, /<KeyTakeaways/);
  assert.deepEqual(post.topics, [
    { slug: 'ai-agents', name: 'AI agents', path: '/blog/topics/ai-agents/' },
    { slug: 'evaluation', name: 'Evaluation', path: '/blog/topics/evaluation/' },
  ]);
  assert.deepEqual(post.cover, {
    url: '/images/blog/agent-boundaries.png',
    alt: 'Illustration of an agent inside a fenced area.',
    credit: 'Fixture credit',
    caption: null,
  });
  assert.equal(post.readingMinutes, 6);
  assert.equal(post.publishedAt.toISOString(), '2026-11-20T09:00:00.000Z');
  assert.equal(post.updatedAt?.toISOString(), '2026-11-28T09:00:00.000Z');
  assert.deepEqual(post.seo, {
    title: 'Fixture SEO title for tool boundaries',
    description: 'Fixture SEO description for the tool boundaries article.',
    image: '/images/blog/agent-boundaries.png',
    imageAlt: 'Fixture social image alt text.',
    imageIsSocial: true,
    canonicalUrl: null,
    noindex: false,
  });
  assert.deepEqual(post.series, {
    slug: 'agents-in-production',
    name: 'Agents in production',
    path: '/blog/series/agents-in-production/',
    position: 1,
    total: 2,
    previous: null,
    next: {
      title: 'Fixture: evaluating agents',
      path: '/blog/evaluating-agents/',
    },
  });
  assert.ok(post.related.length > 0);
  assert.ok(post.related.every((item) => item.lang === 'en' && item.id !== post.id));
});

test('SEO falls back to the cover, then to nothing, and keeps canonical and noindex', () => {
  const base = get('/content/v1/posts/en/agent-boundaries') as ApiPostDetail;
  const coverOnly = toPostSummary({
    ...base,
    seo: { ...base.seo, social_image_url: null, social_image_alt: null },
  });
  assert.equal(coverOnly.seo.image, '/images/blog/agent-boundaries.png');
  assert.equal(coverOnly.seo.imageAlt, 'Illustration of an agent inside a fenced area.');
  assert.equal(coverOnly.seo.imageIsSocial, false);
  const svgCover = toPostSummary({
    ...base,
    cover: { url: 'https://media.sayedstack.com/a.svg', alt: 'A', credit: null, caption: null },
    seo: { ...base.seo, social_image_url: null, social_image_alt: null },
  });
  assert.equal(svgCover.seo.image, null);

  const link = toPost(get('/content/v1/posts/en/fixture-link') as ApiPostDetail);
  assert.equal(link.seo.canonicalUrl, 'https://example.com/article');
  assert.equal(link.seo.noindex, true);
  assert.equal(link.details.externalUrl, 'https://example.com/article');
});

test('maps talk details and leaves updatedAt empty when the post was never edited', () => {
  const talk = toPost(get('/content/v1/posts/en/fixture-talk') as ApiPostDetail);
  assert.equal(talk.kind, 'talk');
  assert.deepEqual(talk.details, {
    externalUrl: null,
    eventName: 'Fixture Conf',
    eventDate: '2026-10-15',
    slidesUrl: 'https://example.com/slides',
    videoUrl: 'https://www.youtube.com/watch?v=naQsFiNxhf4',
  });
  assert.equal(talk.updatedAt, null);
});

test('maps every kind in a listing with summaries only', () => {
  const page = get('/content/v1/posts?lang=en&limit=100') as { items: ApiPost[] };
  const summaries = page.items.map((item) => toPostSummary(item));
  assert.deepEqual(new Set(summaries.map((item) => item.kind)), new Set(kinds));
  assert.ok(summaries.every((item) => !('body' in item)));
});

test('maps topics and series lists and a series with ordered parts', () => {
  const topics = (get('/content/v1/topics?lang=de') as never[]).map((term) =>
    toTerm(term, 'de', 'topic'),
  );
  assert.deepEqual(topics[0], {
    slug: 'ai-agents',
    name: 'KI-Agenten',
    description: 'Agenten mit Werkzeugen bauen und betreiben.',
    postCount: 1,
    path: '/de/blog/topics/ai-agents/',
  });
  const series = toSeries(get('/content/v1/series/en/agents-in-production'), { lang: 'ar-gulf' });
  assert.equal(series.path, '/ar-gulf/blog/series/agents-in-production/');
  assert.deepEqual(
    series.parts.map((part) => part.slug),
    ['agent-boundaries', 'evaluating-agents'],
  );
});
