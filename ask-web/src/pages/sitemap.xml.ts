import type { APIRoute } from 'astro';
import { serverApi } from '../lib/ask/server';
import { unwrap } from '../lib/ask/client';
import { allQuestions, xml } from '../lib/feeds';
import { pageUrl } from '../lib/config';
export const GET: APIRoute = async () => {
  try {
    const [questions, topics] = await Promise.all([
      allQuestions(),
      unwrap(serverApi().GET('/ask/v1/topics')),
    ]);
    const paths = [
      '/',
      '/work',
      ...topics.map((t) => `/topics/${encodeURIComponent(t.slug)}`),
      ...questions.map((q) => `/q/${q.id}`),
    ];
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((path) => `<url><loc>${xml(pageUrl(path))}</loc></url>`).join('')}</urlset>`,
      { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
    );
  } catch {
    return new Response('Ask is temporarily unavailable.', {
      status: 503,
      headers: { 'Retry-After': '30' },
    });
  }
};
