/**
 * A small in-memory stand-in for Content's public API (`content/openapi.json`), for development and tests.
 * Same paths, parameters and JSON shapes. `/__fixture/*` lets tests publish, edit and delete posts.
 */
import {
  author,
  posts as seedPosts,
  series,
  topics,
  type FixturePost,
  type FixtureTerm,
} from './data.ts';

type Lang = 'en' | 'de' | 'ar';
type Json = unknown;
export type FixtureResponse = { status: number; body: Json };

const PREFIX = '/content/v1';
const langs = new Set(['en', 'de', 'ar']);
let posts: FixturePost[] = structuredClone(seedPosts);

/** One draft preview for development (`/preview/{FIXTURE_PREVIEW_ID}`); tests add more. */
export const FIXTURE_PREVIEW_ID = 'fixture-preview-00000000000000000000000000';
const seedPreviews = (): Map<string, FixturePost> =>
  new Map([
    [
      FIXTURE_PREVIEW_ID,
      {
        ...structuredClone(seedPosts[0]!),
        title: 'Fixture draft: tool boundaries, rewritten',
      },
    ],
  ]);
let previews = seedPreviews();

export function resetFixtures(): void {
  posts = structuredClone(seedPosts);
  previews = seedPreviews();
}

const problem = (status: number, title: string): FixtureResponse => ({
  status,
  body: { type: `https://api.sayedstack.com/problems/${status}`, title, status, detail: null },
});

const termText = (term: FixtureTerm, lang: Lang) => term.names[lang] ?? term.names.en;

const newestFirst = (a: FixturePost, b: FixturePost) =>
  b.publishedAt.localeCompare(a.publishedAt) || b.id.localeCompare(a.id);

function apiPost(post: FixturePost, full: boolean) {
  return {
    id: post.id,
    kind: post.kind,
    lang: post.lang,
    slug: post.slug,
    translation_key: post.translationKey ?? null,
    title: post.title,
    description: post.description,
    body_mdx: full ? post.body : null,
    tags: post.tags ?? [],
    topics: post.topics.map((slug) => {
      const topic = topics.find((item) => item.slug === slug)!;
      return { slug, name: termText(topic, post.lang).name };
    }),
    cover: post.cover
      ? {
          url: post.cover.url,
          alt: post.cover.alt,
          credit: post.cover.credit ?? null,
          caption: post.cover.caption ?? null,
        }
      : null,
    seo: {
      title: post.seo?.title ?? post.title,
      description: post.seo?.description ?? post.description,
      social_image_url: post.seo?.socialImageUrl ?? null,
      social_image_alt: post.seo?.socialImageAlt ?? null,
      canonical_url: post.seo?.canonicalUrl ?? null,
      noindex: post.seo?.noindex ?? false,
    },
    details: {
      external_url: post.details?.externalUrl ?? null,
      event_name: post.details?.eventName ?? null,
      event_date: post.details?.eventDate ?? null,
      slides_url: post.details?.slidesUrl ?? null,
      video_url: post.details?.videoUrl ?? null,
    },
    reading_minutes: post.readingMinutes,
    author,
    published_at: post.publishedAt,
    updated_at: post.updatedAt ?? post.publishedAt,
  };
}

function seriesParts(slug: string, lang: Lang): FixturePost[] {
  return posts
    .filter((post) => post.series?.slug === slug && post.lang === lang)
    .sort((a, b) => a.series!.position - b.series!.position);
}

function related(post: FixturePost): FixturePost[] {
  const tags = new Set(post.tags ?? []);
  return posts
    .filter((other) => other.lang === post.lang && other.id !== post.id)
    .map((other) => ({
      other,
      score:
        2 * other.topics.filter((topic) => post.topics.includes(topic)).length +
        (other.tags ?? []).filter((tag) => tags.has(tag)).length,
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || newestFirst(a.other, b.other))
    .slice(0, 3)
    .map(({ other }) => other);
}

function detail(post: FixturePost) {
  let navigation = null;
  if (post.series) {
    const parts = seriesParts(post.series.slug, post.lang);
    const index = parts.findIndex((part) => part.id === post.id);
    const ref = (part: FixturePost | undefined) =>
      part ? { lang: part.lang, slug: part.slug, title: part.title } : null;
    const term = series.find((item) => item.slug === post.series!.slug)!;
    navigation = {
      slug: term.slug,
      name: termText(term, post.lang).name,
      position: index + 1,
      total: parts.length,
      previous: ref(parts[index - 1]),
      next: ref(parts[index + 1]),
    };
  }
  const order = ['en', 'de', 'ar'];
  const translations = post.translationKey
    ? posts
        .filter((other) => other.translationKey === post.translationKey && other.id !== post.id)
        .sort((a, b) => order.indexOf(a.lang) - order.indexOf(b.lang))
        .map((other) => ({ id: other.id, lang: other.lang, slug: other.slug }))
    : [];
  return {
    ...apiPost(post, true),
    series: navigation,
    related: related(post).map((item) => apiPost(item, false)),
    translations,
  };
}

function terms(list: FixtureTerm[], lang: Lang | null, count: (slug: string) => number) {
  return [...list]
    .sort((a, b) => a.slug.localeCompare(b.slug))
    .map((term) => ({
      slug: term.slug,
      ...termText(term, lang ?? 'en'),
      post_count: count(term.slug),
    }));
}

function listPosts(query: URLSearchParams): FixtureResponse {
  const lang = query.get('lang');
  if (lang && !langs.has(lang)) return problem(422, 'Validation failed');
  const limit = Number(query.get('limit') ?? 20);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    return problem(422, 'Validation failed');
  const offset = query.get('cursor') ? Number(atob(query.get('cursor')!)) : 0;
  const matches = posts
    .filter(
      (post) =>
        (!lang || post.lang === lang) &&
        (!query.get('kind') || post.kind === query.get('kind')) &&
        (!query.get('topic') || post.topics.includes(query.get('topic')!)) &&
        (!query.get('tag') || (post.tags ?? []).includes(query.get('tag')!)) &&
        (!query.get('series') || post.series?.slug === query.get('series')),
    )
    .sort(newestFirst);
  const page = matches.slice(offset, offset + limit);
  const next = offset + limit < matches.length ? btoa(String(offset + limit)) : null;
  const full = query.get('fields') === 'full';
  return {
    status: 200,
    body: { items: page.map((post) => apiPost(post, full)), next_cursor: next },
  };
}

export function handle(method: string, url: URL, payload?: Json): FixtureResponse {
  const path = url.pathname.replace(/\/+$/, '');
  if (method === 'GET' && path === '/ask/v1/questions') {
    return {
      status: 200,
      body: {
        items: Array.from({ length: 20 }, (_, index) => ({
          id: `0193a000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
          status: 'answered',
          title: `Fixture question ${index + 1}`,
          question: `Fixture question ${index + 1}: why?`,
          answer: {
            body: `**Fixture answer ${index + 1}**\n\n<script>unsafe()</script>`,
            answered_at: '2026-12-06T12:00:00Z',
            edited_at: null,
          },
          like_count: 20 - index,
        })),
        next_cursor: null,
        total: 20,
      },
    };
  }
  if (path.startsWith('/__fixture/')) return fixtureAdmin(method, path, payload);
  if (method !== 'GET') return problem(405, 'Method not allowed');
  if (!path.startsWith(PREFIX)) return problem(404, 'Not found');
  const parts = path.slice(PREFIX.length).split('/').filter(Boolean).map(decodeURIComponent);
  const queryLang = url.searchParams.get('lang') as Lang | null;
  if (queryLang && !langs.has(queryLang)) return problem(422, 'Validation failed');

  if (parts[0] === 'posts' && parts.length === 1) return listPosts(url.searchParams);
  if (parts[0] === 'posts' && parts[1] === 'by-id' && parts.length === 3) {
    const post = posts.find((item) => item.id === parts[2]);
    if (!post) return problem(404, 'Post not found');
    const { body_mdx: _, ...summary } = apiPost(post, false);
    return { status: 200, body: { ...summary, translations: detail(post).translations } };
  }
  if (parts[0] === 'posts' && parts.length === 3) {
    const [, lang, slug] = parts;
    if (!langs.has(lang!)) return problem(422, 'Validation failed');
    const post = posts.find((item) => item.lang === lang && item.slug === slug);
    return post ? { status: 200, body: detail(post) } : problem(404, 'Post not found');
  }
  if (parts[0] === 'previews' && parts.length === 2) {
    const preview = previews.get(parts[1]!);
    if (!preview) return problem(404, 'Preview not found');
    const body = detail(preview);
    return {
      status: 200,
      body: { ...body, seo: { ...body.seo, noindex: true }, related: [], translations: [] },
    };
  }
  if (parts[0] === 'topics' && parts.length === 1) {
    return {
      status: 200,
      body: terms(
        topics,
        queryLang,
        (slug) =>
          posts.filter(
            (post) => post.topics.includes(slug) && (!queryLang || post.lang === queryLang),
          ).length,
      ),
    };
  }
  if (parts[0] === 'series' && parts.length === 1) {
    return {
      status: 200,
      body: terms(
        series,
        queryLang,
        (slug) =>
          posts.filter(
            (post) => post.series?.slug === slug && (!queryLang || post.lang === queryLang),
          ).length,
      ),
    };
  }
  if (parts[0] === 'series' && parts.length === 3) {
    const [, lang, slug] = parts as [string, Lang, string];
    if (!langs.has(lang)) return problem(422, 'Validation failed');
    const term = series.find((item) => item.slug === slug);
    if (!term) return problem(404, 'Series not found');
    return {
      status: 200,
      body: {
        slug,
        ...termText(term, lang),
        parts: seriesParts(slug, lang).map((post) => apiPost(post, false)),
      },
    };
  }
  return problem(404, 'Not found');
}

function fixtureAdmin(method: string, path: string, payload: Json): FixtureResponse {
  if (method === 'POST' && path === '/__fixture/reset') {
    resetFixtures();
    return { status: 204, body: null };
  }
  const previewId = /^\/__fixture\/previews\/([^/]+)$/.exec(path)?.[1];
  if (method === 'POST' && previewId) {
    previews.set(previewId, payload as FixturePost);
    return { status: 201, body: null };
  }
  if (method === 'POST' && path === '/__fixture/posts') {
    const post = payload as FixturePost;
    posts = posts.filter((item) => item.id !== post.id).concat(post);
    return { status: 201, body: null };
  }
  const id = /^\/__fixture\/posts\/([^/]+)$/.exec(path)?.[1];
  const index = posts.findIndex((post) => post.id === id);
  if (index < 0) return problem(404, 'Fixture post not found');
  if (method === 'PATCH') {
    posts[index] = { ...posts[index]!, ...(payload as Partial<FixturePost>) };
    return { status: 204, body: null };
  }
  if (method === 'DELETE') {
    posts.splice(index, 1);
    return { status: 204, body: null };
  }
  return problem(405, 'Method not allowed');
}
