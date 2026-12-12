/**
 * An in-memory Content admin API that follows content/openapi.json closely enough for UI tests: revisions and
 * 409s, a small publish checklist, publish-blocked, slug conflicts, topics, series order (ADR 0017), media and
 * draft previews (ADR 0018).
 * Framework-free, so Vitest (through MSW) and Playwright (through page.route) share it.
 */
import type { components } from '../src/modules/content/api/schema';

type S = components['schemas'];
type Post = S['AdminPostOut'];
type Term = S['TermOut'];
type Media = S['MediaOut'];
type Check = S['CheckOut'];
export type FakeResponse = { status: number; body?: unknown; headers?: Record<string, string> };

const PREFIX = '/content/v1/admin';
let counter = 0;
const id = () => `0190a5d0-0000-7000-8000-${String(++counter).padStart(12, '0')}`;

function problem(
  status: number,
  slug: string,
  title: string,
  extra: Record<string, unknown> = {},
): FakeResponse {
  return {
    status,
    body: {
      type: `https://api.sayedstack.com/problems/${slug}`,
      title,
      status,
      request_id: `req-${slug}`,
      ...extra,
    },
    headers: { 'content-type': 'application/problem+json' },
  };
}

export function checksFor(p: Omit<Post, 'checks'>): Check[] {
  const checks: Check[] = [];
  const error = (code: string, field: string, message: string) =>
    checks.push({ code, level: 'error', field, message });
  const warn = (code: string, field: string, message: string) =>
    checks.push({ code, level: 'warning', field, message });
  if (!p.description.trim())
    error('description-missing', 'description', 'Write a short description for listings and search results.');
  if (p.topic_ids.length === 0)
    error('topics-missing', 'topic_ids', 'Choose at least one topic so readers can find the post.');
  if (p.cover && !p.cover.alt.trim())
    error('cover-alt-missing', 'cover.alt', 'Describe the cover image for screen readers.');
  if (['article', 'note', 'snippet'].includes(p.kind) && !p.body_mdx.trim())
    error('body-missing', 'body_mdx', 'Write the body.');
  if (p.kind === 'link' && !p.details.external_url)
    error('link-url-missing', 'details.external_url', 'A link post needs the URL it points to.');
  const title = p.seo.title ?? p.title;
  if (title.length > 60)
    warn(
      'seo-title-length',
      'seo.title',
      `Search results cut titles after about 60 characters (${title.length} now).`,
    );
  if (!p.seo.social_image_url)
    warn('social-image-missing', 'seo.social_image_url', 'Add a 1200×630 PNG or JPEG for link previews.');
  if (p.kind === 'article' && !p.cover)
    warn('cover-missing', 'cover', 'Articles look better in listings with a cover image.');
  return checks;
}

const summary = (p: Post): S['AdminPostSummaryOut'] => ({
  id: p.id,
  kind: p.kind,
  lang: p.lang,
  slug: p.slug,
  title: p.title,
  status: p.status,
  revision: p.revision,
  topic_ids: p.topic_ids,
  tags: p.tags,
  published_at: p.published_at,
  created_at: p.created_at,
  updated_at: p.updated_at,
  translation_key: p.translation_key,
  series: p.series,
});

export class FakeContent {
  posts = new Map<string, Post>();
  topics = new Map<string, Term>();
  series = new Map<string, Term>();
  media: Media[] = [];
  now = () => new Date(Date.UTC(2026, 11, 6, 12, 0, this.tick++)).toISOString();
  tick = 0;
  calls: { method: string; path: string; body?: unknown }[] = [];
  /** Answer the next call to this path with a problem instead (e.g. to test a 500). */
  failNext = new Map<string, FakeResponse>();
  previews = new Map<string, S['PreviewIn']>();
  /** The browser mock has no site to render previews, so the editor shows its quick preview there. */
  previewsAvailable = true;

  addTopic(slug: string, name: string): Term {
    const t: Term = {
      id: id(),
      slug,
      translations: { en: { name, description: '' } },
      created_at: this.now(),
      updated_at: this.now(),
    };
    this.topics.set(t.id, t);
    return t;
  }

  addSeries(slug: string, name: string): Term {
    const t: Term = {
      id: id(),
      slug,
      translations: { en: { name, description: '' } },
      created_at: this.now(),
      updated_at: this.now(),
    };
    this.series.set(t.id, t);
    return t;
  }

  addPost(fields: Partial<Post> & Pick<Post, 'title' | 'slug'>): Post {
    const base: Omit<Post, 'checks'> = {
      id: id(),
      kind: 'article',
      lang: 'en',
      status: 'draft',
      revision: 1,
      topic_ids: [],
      tags: [],
      published_at: null,
      created_at: this.now(),
      updated_at: this.now(),
      translation_key: null,
      description: '',
      body_mdx: '',
      cover: null,
      seo: {
        title: null,
        description: null,
        social_image_url: null,
        social_image_alt: null,
        canonical_url: null,
        noindex: false,
      },
      details: { external_url: null, event_name: null, event_date: null, slides_url: null, video_url: null },
      series: null,
      reading_minutes: 1,
      author: { name: 'Sayed', login: 'elsayed85', picture: null },
      ...fields,
    };
    const post = { ...base, checks: checksFor(base) };
    this.posts.set(post.id, post);
    return post;
  }

  handle(method: string, url: URL, body?: unknown): FakeResponse {
    const path = url.pathname;
    this.calls.push({ method, path, body });
    const failure = this.failNext.get(`${method} ${path}`);
    if (failure) {
      this.failNext.delete(`${method} ${path}`);
      return failure;
    }
    if (!path.startsWith(PREFIX)) return problem(404, 'not-found', 'Not Found');
    const parts = path.slice(PREFIX.length).split('/').filter(Boolean);
    const [resource, itemId, action] = parts;

    if (resource === 'posts') return this.postsRoute(method, url, itemId, action, body);
    if (resource === 'previews') return this.previewRoute(method, itemId, body as S['PreviewIn']);
    if (resource === 'topics') return this.termRoute(this.topics, 'topic', method, itemId, body);
    if (resource === 'series') {
      if (action === 'order' && method === 'PUT' && itemId)
        return this.order(itemId, body as S['SeriesOrderIn']);
      return this.termRoute(this.series, 'series', method, itemId, body);
    }
    if (resource === 'media') {
      if (method === 'GET')
        return { status: 200, body: { items: [...this.media].reverse(), next_cursor: null } };
      if (method === 'POST') {
        const file = body as File;
        const m: Media = {
          id: id(),
          url: `https://media.test/${file.name}`,
          content_type: file.type || 'image/png',
          size_bytes: file.size,
          width: 1200,
          height: 630,
          original_filename: file.name,
          created_at: this.now(),
        };
        this.media.push(m);
        return { status: 201, body: m };
      }
    }
    return problem(404, 'not-found', 'Not Found');
  }

  /** Draft previews (ADR 0018): an unguessable id the site renders at /preview/{id}. */
  private previewRoute(method: string, previewId: string | undefined, body: S['PreviewIn']): FakeResponse {
    const expires_at = new Date(Date.parse(this.now()) + 2 * 3600_000).toISOString();
    if (method === 'POST' && !previewId && !this.previewsAvailable)
      return problem(404, 'not-found', 'No site to render previews in the mock');
    if (method === 'POST' && !previewId) {
      const created = `preview-${++counter}`.padEnd(43, 'x');
      this.previews.set(created, body);
      return { status: 201, body: { id: created, expires_at } };
    }
    if (method === 'PUT' && previewId) {
      if (!this.previews.has(previewId)) return problem(404, 'preview-not-found', 'No such preview');
      this.previews.set(previewId, body);
      return { status: 200, body: { id: previewId, expires_at } };
    }
    return problem(404, 'not-found', 'Not Found');
  }

  private postsRoute(
    method: string,
    url: URL,
    postId?: string,
    action?: string,
    body?: unknown,
  ): FakeResponse {
    if (!postId) {
      if (method === 'GET') {
        const q = url.searchParams;
        const limit = Number(q.get('limit') ?? 20);
        const start = Number(q.get('cursor') ?? 0);
        const all = [...this.posts.values()]
          .filter((p) => !q.get('series_id') || p.series?.series_id === q.get('series_id'))
          .filter((p) => !q.get('status') || p.status === q.get('status'))
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        const items = all.slice(start, start + limit).map(summary);
        return {
          status: 200,
          body: { items, next_cursor: start + limit < all.length ? String(start + limit) : null },
        };
      }
      if (method === 'POST') return this.write(null, body as S['PostIn']);
    }
    const post = postId ? this.posts.get(postId) : undefined;
    if (!post) return problem(404, 'post-not-found', 'No such post');
    if (!action) {
      if (method === 'GET') return { status: 200, body: post };
      if (method === 'PUT') {
        const input = body as S['PostReplaceIn'];
        if (input.revision !== post.revision) {
          return problem(409, 'revision-conflict', 'The post changed since you loaded it', {
            detail: 'Reload the post, reapply your change, and save again.',
            current_revision: post.revision,
          });
        }
        return this.write(post, input);
      }
      if (method === 'DELETE') {
        this.posts.delete(post.id);
        return { status: 204 };
      }
    }
    if (action === 'publish' && method === 'POST') {
      if (post.status === 'published')
        return problem(409, 'illegal-transition', "Not possible in the post's current state");
      const errors = post.checks.filter((c) => c.level === 'error');
      if (errors.length)
        return problem(422, 'publish-blocked', 'Fix the checklist errors first', { checks: errors });
      const now = this.now();
      return this.store({
        ...post,
        status: 'published',
        published_at: post.published_at ?? now,
        revision: post.revision + 1,
        updated_at: now,
      });
    }
    if (action === 'unpublish' && method === 'POST') {
      const now = this.now();
      return this.store({ ...post, status: 'draft', revision: post.revision + 1, updated_at: now });
    }
    return problem(404, 'not-found', 'Not Found');
  }

  private write(existing: Post | null, input: S['PostIn'] | S['PostReplaceIn']): FakeResponse {
    const clash = [...this.posts.values()].find(
      (p) => p.lang === input.lang && p.slug === input.slug && p.id !== existing?.id,
    );
    if (clash)
      return problem(409, 'slug-taken', 'Already taken', {
        detail: 'Another post in this language already uses this slug.',
      });
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) {
      return problem(422, 'invalid-post', 'The post is not valid', {
        errors: [
          {
            field: 'slug',
            code: 'slug-format',
            message: 'Use lowercase letters, digits and single hyphens.',
          },
        ],
      });
    }
    const now = this.now();
    const next = {
      ...(existing ?? this.addPost({ title: input.title, slug: input.slug })),
      kind: input.kind,
      lang: input.lang,
      slug: input.slug,
      title: input.title,
      description: input.description ?? '',
      body_mdx: input.body_mdx ?? '',
      translation_key: input.translation_key ?? null,
      tags: input.tags ?? [],
      topic_ids: input.topic_ids ?? [],
      cover: input.cover
        ? {
            url: input.cover.url,
            alt: input.cover.alt ?? '',
            credit: input.cover.credit ?? null,
            caption: input.cover.caption ?? null,
          }
        : null,
      seo: {
        title: input.seo?.title ?? null,
        description: input.seo?.description ?? null,
        social_image_url: input.seo?.social_image_url ?? null,
        social_image_alt: input.seo?.social_image_alt ?? null,
        canonical_url: input.seo?.canonical_url ?? null,
        noindex: input.seo?.noindex ?? false,
      },
      details: {
        external_url: input.details?.external_url ?? null,
        event_name: input.details?.event_name ?? null,
        event_date: input.details?.event_date ?? null,
        slides_url: input.details?.slides_url ?? null,
        video_url: input.details?.video_url ?? null,
      },
      series: input.series ?? null,
      revision: existing ? existing.revision + 1 : 1,
      updated_at: now,
    };
    const res = this.store(next);
    return existing ? res : { ...res, status: 201 };
  }

  private store(post: Post): FakeResponse {
    const { checks: _old, ...rest } = post;
    const stored = { ...rest, checks: checksFor(rest) };
    this.posts.set(stored.id, stored);
    return { status: 200, body: stored };
  }

  private termRoute(
    map: Map<string, Term>,
    what: string,
    method: string,
    termId?: string,
    body?: unknown,
  ): FakeResponse {
    if (!termId) {
      if (method === 'GET') return { status: 200, body: [...map.values()] };
      if (method === 'POST') {
        const input = body as S['TermIn'];
        if ([...map.values()].some((t) => t.slug === input.slug))
          return problem(409, 'slug-taken', 'Already taken');
        const t: Term = {
          id: id(),
          slug: input.slug,
          translations: Object.fromEntries(
            Object.entries(input.translations).map(([k, v]) => [
              k,
              { name: v.name, description: v.description ?? '' },
            ]),
          ),
          created_at: this.now(),
          updated_at: this.now(),
        };
        map.set(t.id, t);
        return { status: 201, body: t };
      }
    }
    const term = termId ? map.get(termId) : undefined;
    if (!term) return problem(404, `${what}-not-found`, `No such ${what}`);
    if (method === 'GET') return { status: 200, body: term };
    if (method === 'PUT') {
      const input = body as S['TermIn'];
      const t: Term = {
        ...term,
        slug: input.slug,
        translations: Object.fromEntries(
          Object.entries(input.translations).map(([k, v]) => [
            k,
            { name: v.name, description: v.description ?? '' },
          ]),
        ),
        updated_at: this.now(),
      };
      map.set(t.id, t);
      return { status: 200, body: t };
    }
    if (method === 'DELETE') {
      const used = [...this.posts.values()].some(
        (p) => p.topic_ids.includes(term.id) || p.series?.series_id === term.id,
      );
      if (used)
        return problem(409, 'in-use', 'Still used by posts', { detail: 'Move or delete those posts first.' });
      map.delete(term.id);
      return { status: 204 };
    }
    return problem(404, 'not-found', 'Not Found');
  }

  private order(seriesId: string, input: S['SeriesOrderIn']): FakeResponse {
    if (!this.series.has(seriesId)) return problem(404, 'series-not-found', 'No such series');
    const current = [...this.posts.values()].filter(
      (p) => p.series?.series_id === seriesId && p.lang === input.lang,
    );
    const ids = new Set(input.post_ids);
    if (
      ids.size !== input.post_ids.length ||
      ids.size !== current.length ||
      current.some((p) => !ids.has(p.id))
    ) {
      return problem(422, 'series-order-mismatch', "The order doesn't match the series", {
        detail: 'List each post of the series in this language exactly once. Reload and try again.',
      });
    }
    const now = this.now();
    const result = input.post_ids.map((postId, i) => {
      const p = this.posts.get(postId) as Post;
      if (p.series?.position === i + 1) return p;
      const moved = {
        ...p,
        series: { series_id: seriesId, position: i + 1 },
        revision: p.revision + 1,
        updated_at: now,
      };
      this.posts.set(p.id, moved);
      return moved;
    });
    return { status: 200, body: result.map(summary) };
  }
}
