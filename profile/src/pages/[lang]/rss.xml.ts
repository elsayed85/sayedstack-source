import type { APIRoute } from 'astro';
import { blogFeed } from '../../lib/feed';
import { notFound, withContent } from '../../lib/content/responses';
import { content } from '../../lib/content/site';

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const lang = params.lang;
  if (lang !== 'de' && lang !== 'ar') return notFound();
  const client = await content();
  return withContent(() => blogFeed(client, lang));
};
