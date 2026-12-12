/**
 * Draft previews (ADR 0018): `/preview/{id}` shows a post the dashboard is writing, with the same page a
 * reader gets. Content keeps the draft under an unguessable id for two hours; the id is the permission.
 * The page is never indexed or cached, and a body the parser refuses shows its problems instead of a 500,
 * because a half-written draft is normal here.
 */
import type { ContentClient } from './client.ts';
import { switchPaths, translationGroup } from './localize.ts';
import { toPost } from './mapping.ts';
import type { BlogRoute } from './routes.ts';
import { bodyCacheKey } from '../mdx/cache.ts';
import { BodyRefusedError, prepareBody, type PreparedBody } from '../mdx/prepare.ts';
import type { ContentLanguage } from '../../i18n/routing.ts';

type PostRoute = Extract<BlogRoute, { type: 'post' }>;

export type PreviewPage = { lang: ContentLanguage; route: PostRoute } & (
  { body: { cacheKey: string; prepared: PreparedBody } } | { refused: string[] }
);

/** Content's ids are 43 URL-safe characters; anything else is not worth a request. */
export const isPreviewId = (id: string) => /^[A-Za-z0-9_-]{20,100}$/.test(id);

export async function loadPreview(client: ContentClient, id: string): Promise<PreviewPage | null> {
  if (!isPreviewId(id)) return null;
  const api = await client.getPreview(id);
  if (!api) return null;
  const lang = api.lang;
  const post = toPost(api, { lang });
  post.seo.noindex = true;
  // The live post may share this post id: keep the draft's rendered body out of its cache slot.
  post.id = `preview:${id}`;
  const route: PostRoute = {
    type: 'post',
    post,
    fallback: false,
    alternates: {},
    switchPaths: switchPaths(translationGroup([], api)),
  };
  try {
    return {
      lang,
      route,
      body: { cacheKey: bodyCacheKey(post.id, post.body), prepared: prepareBody(post.body) },
    };
  } catch (error) {
    if (error instanceof BodyRefusedError) return { lang, route, refused: error.problems };
    throw error;
  }
}
