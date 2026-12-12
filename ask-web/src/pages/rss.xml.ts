import type { APIRoute } from 'astro';
import { serverApi } from '../lib/ask/server';
import { unwrap } from '../lib/ask/client';
import { rss } from '../lib/feeds';
export const GET: APIRoute = async () => {
  try {
    const page = await unwrap(
      serverApi().GET('/ask/v1/questions', {
        params: { query: { status: 'answered', sort: 'newest', limit: 100 } },
      }),
    );
    return new Response(rss(page.items), {
      headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
    });
  } catch {
    return new Response('Ask is temporarily unavailable.', {
      status: 503,
      headers: { 'Retry-After': '30' },
    });
  }
};
