/**
 * Typed client for Content's public read API (`openapi.json`, generated `api-types.ts`).
 *
 * Failure policy (ADR 0013/0014): a network error, a timeout, 429 or any 5xx means Content is unavailable
 * and the page answers 503; 404 means "no such thing" (null); any other status is a bug and throws.
 */
import type { components, operations } from './api-types.ts';
import type { ApiPost, ApiPostDetail, ApiSeriesDetail, ApiTerm } from './mapping.ts';

type ListQuery = NonNullable<operations['list_posts_content_v1_posts_get']['parameters']['query']>;
type Lang = ApiPost['lang'];

export type PostFilter = Partial<Pick<ListQuery, 'lang' | 'kind' | 'topic' | 'tag' | 'series'>>;
export type ListOptions = PostFilter & Partial<Pick<ListQuery, 'fields' | 'limit' | 'cursor'>>;
export type PostPage = { items: ApiPost[]; nextCursor: string | null };

export class ContentUnavailableError extends Error {
  name = 'ContentUnavailableError';
}

/** Content refused the request (4xx other than 404 and 429): a bad cursor or slug, or a site bug. */
export class ContentRequestError extends Error {
  name = 'ContentRequestError';
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type ContentClientOptions = {
  baseUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

export type ContentClient = ReturnType<typeof createContentClient>;

const MAX_PAGE = 100;

/** A URL for error messages and logs: a draft preview's id is the permission to read it (ADR 0018). */
const forLog = (url: string) => url.replace(/(\/previews\/)[^/?]+/, '$1{id}');

export function createContentClient({
  baseUrl,
  fetch: fetcher = globalThis.fetch,
  timeoutMs = 2500,
}: ContentClientOptions) {
  const base = baseUrl.replace(/\/+$/, '');

  async function send(url: string): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fetcher(url, {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        // A kept-alive connection the server closed fails fast with a TypeError: retry that once.
        // Timeouts are not retried; a slow API should become a quick 503.
        const dropped = error instanceof TypeError;
        if (dropped && attempt === 1) continue;
        throw new ContentUnavailableError(`Content API request failed: ${forLog(url)}`, {
          cause: error,
        });
      }
    }
  }

  async function get<T>(
    path: string,
    query: Record<string, string | number | null | undefined> = {},
  ) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
    }
    const search = params.size ? `?${params}` : '';
    const url = `${base}${path}${search}`;
    const response = await send(url);
    if (response.status === 404) {
      await response.body?.cancel();
      return null;
    }
    if (response.status === 429 || response.status >= 500) {
      await response.body?.cancel();
      throw new ContentUnavailableError(`Content API answered ${response.status}: ${forLog(url)}`);
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(
        `Content API answered ${response.status} for ${forLog(url)}: ${detail.slice(0, 300)}`,
      );
    }
    return (await response.json()) as T;
  }

  const segment = (value: string) => encodeURIComponent(value);

  async function listPosts(options: ListOptions = {}): Promise<PostPage> {
    const page = await get<{ items: ApiPost[]; next_cursor: string | null }>('/posts', options);
    if (!page) throw new Error('Content API has no /posts endpoint.');
    return { items: page.items, nextCursor: page.next_cursor };
  }

  return {
    listPosts,
    /** Every published post matching the filter, following cursors. For feeds, sitemaps and search. */
    async allPosts(filter: PostFilter = {}, pageSize = MAX_PAGE): Promise<ApiPost[]> {
      const items: ApiPost[] = [];
      let cursor: string | undefined;
      do {
        const page = await listPosts({ ...filter, limit: pageSize, cursor });
        items.push(...page.items);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return items;
    },
    getPost: (lang: Lang, slug: string) =>
      get<ApiPostDetail>(`/posts/${segment(lang)}/${segment(slug)}`),
    getPostById: (id: string) =>
      get<components['schemas']['PublicPostRefOut']>(`/posts/by-id/${segment(id)}`),
    async listTopics(lang?: Lang): Promise<ApiTerm[]> {
      return (await get<ApiTerm[]>('/topics', { lang })) ?? [];
    },
    async listSeries(lang?: Lang): Promise<ApiTerm[]> {
      return (await get<ApiTerm[]>('/series', { lang })) ?? [];
    },
    getSeries: (lang: Lang, slug: string) =>
      get<ApiSeriesDetail>(`/series/${segment(lang)}/${segment(slug)}`),
    /** A draft preview (ADR 0018): a post's shape, unpublished, by its unguessable id. */
    getPreview: (id: string) => get<ApiPostDetail>(`/previews/${segment(id)}`),
  };
}
