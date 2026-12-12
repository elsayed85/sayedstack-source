import rss from '@astrojs/rss';
import { site } from '../data/site';
import { copy, type ContentLanguage } from '../i18n';
import type { ContentClient } from './content/client';
import { readerPosts } from './content/localize';

const FEED_SIZE = 50;

/**
 * The newest posts for one language's readers, rendered on request (ADR 0013): the language's own posts and
 * untranslated English ones (ADR 0015), each linking to its own address.
 */
export async function blogFeed(client: ContentClient, lang: ContentLanguage): Promise<Response> {
  const origin = import.meta.env.PUBLIC_SITE_URL?.trim();
  if (!origin) return new Response('Feeds need PUBLIC_SITE_URL.', { status: 404 });
  const posts = (await readerPosts(client, lang)).slice(0, FEED_SIZE);
  const response = await rss({
    title: `${site.name} — ${copy[lang].nav.blog}`,
    description: copy[lang].blog.meta,
    site: origin,
    customData: `<language>${lang}</language>`,
    trailingSlash: true,
    items: posts.map((post) => ({
      title: post.title,
      description: post.description,
      link: post.canonicalPath,
      pubDate: post.publishedAt,
      categories: [...post.topics.map((topic) => topic.name), ...post.tags],
    })),
  });
  response.headers.set('Cache-Control', 'no-cache');
  return response;
}
