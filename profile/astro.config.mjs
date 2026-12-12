import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import expressiveCode from 'astro-expressive-code';
import icon from 'astro-icon';
import sitemap from '@astrojs/sitemap';
import { loadEnv } from 'vite';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Prerendered pages land in dist/client when the site builds with the Node adapter.
const buildDirectory = fileURLToPath(new URL('./dist/client/', import.meta.url));

function isIndexablePage(page) {
  const pathname = new URL(page).pathname;
  if (pathname === '/404' || pathname === '/404.html' || pathname.endsWith('/rss.xml')) {
    return false;
  }
  const output = join(buildDirectory, pathname, 'index.html');
  if (!existsSync(output)) return false;
  return !readFileSync(output, 'utf8').includes('name="robots" content="noindex');
}

const rawSiteUrl = loadEnv(
  process.env.NODE_ENV === 'development' ? 'development' : 'production',
  process.cwd(),
  'PUBLIC_',
).PUBLIC_SITE_URL?.trim();
let site;
if (rawSiteUrl) {
  const url = new URL(rawSiteUrl);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('PUBLIC_SITE_URL must be a site origin, for example https://example.com');
  }
  site = url.origin;
}

export default defineConfig({
  site,
  // Pages are prerendered unless they opt out with `export const prerender = false`: the blog renders
  // from the Content API on each request (ADR 0013).
  output: 'static',
  adapter: node({ mode: 'standalone' }),
  security: { checkOrigin: true },
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
  integrations: [
    expressiveCode({ themes: ['github-dark'] }),
    icon({ iconDir: 'public/icons' }),
    ...(site
      ? [
          sitemap({
            filter: isIndexablePage,
            // Posts change between builds, so the server lists them (src/pages/sitemap-blog.xml.ts).
            customSitemaps: [`${site}/sitemap-blog.xml`],
          }),
        ]
      : []),
  ],
  trailingSlash: 'ignore',
});
