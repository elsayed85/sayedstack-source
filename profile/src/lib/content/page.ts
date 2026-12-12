/**
 * What a request-rendered `/blog/...` page needs: the route's data, and for a post its rendered body from
 * the cache or a freshly prepared tree to render. Outages and missing things come back as Responses.
 */
import { loadBlogRoute, type BlogRoute } from './routes';
import { notFound, withContent } from './responses';
import { content } from './site';
import { bodyCache, bodyCacheKey, type RenderedBody } from '../mdx/cache';
import { BodyRefusedError, prepareBody, type PreparedBody } from '../mdx/prepare';
import type { Language } from '../../i18n';

export type ResolvedBlogPage = {
  route: Exclude<BlogRoute, { type: 'redirect' } | { type: 'notFound' }>;
  body?: { cacheKey: string; cached?: RenderedBody; prepared?: PreparedBody };
};

const redirectTo = (location: string, status = 301) =>
  new Response(null, { status, headers: { Location: location, 'Cache-Control': 'no-cache' } });

export async function resolveBlogPage(
  lang: Language,
  path: string | undefined,
  url: URL,
): Promise<ResolvedBlogPage | Response> {
  const segments = (path ?? '').split('/').filter(Boolean);
  const pageParam = url.searchParams.get('page');
  let page: number | undefined;
  if (pageParam !== null) {
    if (!/^[1-9]\d{0,4}$/.test(pageParam)) return notFound();
    // Page one has one address: the listing without a query.
    if (pageParam === '1') return redirectTo(url.pathname);
    page = Number(pageParam);
  }
  const client = await content();
  const route = await withContent(() => loadBlogRoute(client, lang, segments, { page }));
  if (route instanceof Response) return route;
  if (route.type === 'notFound') return notFound();
  if (route.type === 'redirect') return redirectTo(route.location, route.status);
  if (route.type !== 'post') return { route };

  const { post } = route;
  const cacheKey = bodyCacheKey(post.id, post.body);
  const cached = bodyCache.get(cacheKey);
  if (cached) return { route, body: { cacheKey, cached } };
  try {
    return { route, body: { cacheKey, prepared: prepareBody(post.body) } };
  } catch (error) {
    if (error instanceof BodyRefusedError) {
      // Content checks bodies on save, but this parser is the authority (ADR 0011, 0013).
      console.error(
        JSON.stringify({
          level: 'error',
          msg: 'post body refused',
          post: post.id,
          problems: error.problems,
        }),
      );
    }
    throw error;
  }
}
