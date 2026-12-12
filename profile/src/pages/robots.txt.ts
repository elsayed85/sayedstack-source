import type { APIRoute } from 'astro';
import { productionUrl } from '../lib/seo';

export const GET: APIRoute = () => {
  const sitemap = productionUrl('/sitemap-index.xml');
  return new Response(
    `User-agent: *\nAllow: /\n# Search data for the site's search dialog, not pages.\nDisallow: /search/\n# Draft previews for the dashboard (ADR 0018).\nDisallow: /preview/\n${sitemap ? `Sitemap: ${sitemap}\n` : ''}`,
    {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    },
  );
};
