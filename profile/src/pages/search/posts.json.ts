import type { APIRoute } from 'astro';
import { languageOptions, type ContentLanguage } from '../../i18n/routing';
import { readerPosts } from '../../lib/content/localize';
import { ContentUnavailableError } from '../../lib/content/client';
import { content } from '../../lib/content/site';
import { searchEntries } from '../../lib/post-search';

export const prerender = false;

/** The posts a language's readers see, as search entries for the search dialog (src/lib/post-search.ts). */
export const GET: APIRoute = async ({ url }) => {
  const lang = url.searchParams.get('lang') ?? 'en';
  if (!(languageOptions as readonly string[]).includes(lang)) {
    return Response.json({ error: 'Unknown language.' }, { status: 400 });
  }
  try {
    const client = await content();
    const posts = await readerPosts(client, lang as ContentLanguage);
    return Response.json(searchEntries(posts), {
      // Short-lived: a new or deleted post reaches search within a minute.
      headers: { 'Cache-Control': 'public, max-age=60' },
    });
  } catch (error) {
    if (!(error instanceof ContentUnavailableError)) throw error;
    return Response.json(
      { error: 'Posts are unavailable just now.' },
      { status: 503, headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' } },
    );
  }
};
