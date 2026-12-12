import type { APIRoute } from 'astro';
import { pageUrl } from '../lib/config';
export const GET: APIRoute = () =>
  new Response(
    `User-agent: *\nAllow: /\nDisallow: /t\nDisallow: /my\nDisallow: /account\nDisallow: /auth/\nSitemap: ${pageUrl('/sitemap.xml')}\n`,
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
