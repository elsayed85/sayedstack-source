import assert from 'node:assert/strict';
import test from 'node:test';
import { handle } from './fixtures/content-api/api.ts';
import type { ApiPost } from '../src/lib/content/mapping.ts';
import {
  hreflangPaths,
  localizedPosts,
  mergeSeriesParts,
  readerPath,
  switchPaths,
  translationGroup,
} from '../src/lib/content/localize.ts';

const all = () =>
  (handle('GET', new URL('http://fixture/content/v1/posts?limit=100')).body as { items: ApiPost[] })
    .items;

const post = (overrides: Partial<ApiPost> & Pick<ApiPost, 'id' | 'lang' | 'slug'>): ApiPost =>
  ({
    ...all()[0]!,
    translation_key: null,
    published_at: '2026-11-01T09:00:00Z',
    ...overrides,
  }) as ApiPost;

test('English lists English posts only', () => {
  const posts = localizedPosts(all(), 'en');
  assert.ok(posts.length > 0);
  assert.ok(posts.every((item) => item.lang === 'en'));
});

test('German shows the German version where one exists, else English', () => {
  const posts = localizedPosts(all(), 'de');
  const slugs = posts.map((item) => `${item.lang}:${item.slug}`);
  assert.ok(slugs.includes('de:agenten-grenzen'));
  assert.ok(!slugs.includes('en:agent-boundaries'), 'the translated English post is replaced');
  assert.ok(slugs.includes('en:evaluating-agents'), 'an untranslated English post falls back');
  assert.ok(!slugs.some((slug) => slug.startsWith('ar:')));
  assert.equal(posts.length, localizedPosts(all(), 'en').length);
});

test('posts with neither the language nor English are left out', () => {
  const posts = [post({ id: '1', lang: 'ar', slug: 'only-arabic' })];
  assert.deepEqual(localizedPosts(posts, 'de'), []);
  assert.equal(localizedPosts(posts, 'ar').length, 1);
});

test('merged lists stay newest first', () => {
  const posts = [
    post({ id: '1', lang: 'en', slug: 'old', published_at: '2026-01-01T00:00:00Z' }),
    post({ id: '2', lang: 'de', slug: 'neu', published_at: '2026-06-01T00:00:00Z' }),
    post({ id: '3', lang: 'en', slug: 'mid', published_at: '2026-03-01T00:00:00Z' }),
  ];
  assert.deepEqual(
    localizedPosts(posts, 'de').map((item) => item.slug),
    ['neu', 'mid', 'old'],
  );
});

test('a reader path keeps the reader in their language', () => {
  assert.equal(readerPath('de', { lang: 'en', slug: 'x' }), '/de/blog/x/');
  assert.equal(readerPath('de', { lang: 'de', slug: 'x' }), '/de/blog/x/');
  assert.equal(readerPath('en', { lang: 'en', slug: 'x' }), '/blog/x/');
  // Regional Arabic interfaces read posts at /ar/.
  assert.equal(readerPath('ar-gulf', { lang: 'en', slug: 'x' }), '/ar/blog/x/');
});

test('hreflang lists real translations only; the switcher falls back to English', () => {
  const group = translationGroup(
    all(),
    all().find((item) => item.slug === 'agent-boundaries')!,
  );
  assert.deepEqual(hreflangPaths(group), {
    en: '/blog/agent-boundaries/',
    de: '/de/blog/agenten-grenzen/',
    ar: '/ar/blog/agent-boundaries-ar/',
  });

  const lonely = translationGroup(
    all(),
    all().find((item) => item.slug === 'evaluating-agents')!,
  );
  assert.deepEqual(hreflangPaths(lonely), {}, 'one version has no hreflang');
  assert.deepEqual(switchPaths(lonely), {
    en: '/blog/evaluating-agents/',
    de: '/de/blog/evaluating-agents/',
    ar: '/ar/blog/evaluating-agents/',
  });

  const german = translationGroup([], post({ id: '9', lang: 'de', slug: 'nur-deutsch' }));
  assert.deepEqual(switchPaths(german), {
    en: '/blog/',
    de: '/de/blog/nur-deutsch/',
    ar: '/ar/blog/',
  });
});

test('series parts follow the English order with translations swapped in', () => {
  const en = [
    post({ id: 'e1', lang: 'en', slug: 'one', translation_key: 'one' }),
    post({ id: 'e2', lang: 'en', slug: 'two', translation_key: 'two' }),
    post({ id: 'e3', lang: 'en', slug: 'three' }),
  ];
  const de = [
    post({ id: 'd2', lang: 'de', slug: 'zwei', translation_key: 'two' }),
    post({ id: 'd9', lang: 'de', slug: 'extra' }),
  ];
  assert.deepEqual(
    mergeSeriesParts(de, en).map((item) => item.slug),
    ['one', 'zwei', 'extra', 'three'],
  );
  assert.deepEqual(
    mergeSeriesParts(en, en).map((item) => item.slug),
    ['one', 'two', 'three'],
  );
  assert.deepEqual(
    mergeSeriesParts(de, []).map((item) => item.slug),
    ['zwei', 'extra'],
  );
});
