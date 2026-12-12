import type { APIRoute } from 'astro';
import { blogFeed } from '../lib/feed';
import { withContent } from '../lib/content/responses';
import { content } from '../lib/content/site';

export const prerender = false;

export const GET: APIRoute = async () => {
  const client = await content();
  return withContent(() => blogFeed(client, 'en'));
};
