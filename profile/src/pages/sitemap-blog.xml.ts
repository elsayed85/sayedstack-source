import type { APIRoute } from 'astro';
import { notFound, withContent } from '../lib/content/responses';
import { content } from '../lib/content/site';
import { blogSitemapEntries, renderSitemap } from '../lib/content/sitemap';

export const prerender = false;

export const GET: APIRoute = async () => {
  const origin = import.meta.env.PUBLIC_SITE_URL?.trim();
  if (!origin) return notFound();
  const client = await content();
  return withContent(async () => {
    const xml = renderSitemap(origin, await blogSitemapEntries(client));
    return new Response(xml, {
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-cache' },
    });
  });
};
