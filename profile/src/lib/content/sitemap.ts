/**
 * The blog part of the sitemap, built on request (ADR 0014): every indexable post at its own address with its
 * last change, plus every listing that has posts in each UI language. Listings fall back to English
 * (ADR 0015); fallback post pages are not listed, since their canonical is the English post.
 */
import type { ContentClient } from './client.ts';
import { everyPost, localizedPosts } from './localize.ts';
import {
  blogPath,
  kindPath,
  kinds,
  seriesIndexPath,
  seriesPath,
  toPostSummary,
  topicPath,
  topicsPath,
} from './mapping.ts';
import { contentLanguage, languageOptions, languages } from '../../i18n/routing.ts';

export type SitemapEntry = { path: string; lastmod?: string };

export async function blogSitemapEntries(client: ContentClient): Promise<SitemapEntry[]> {
  const [all, ...seriesLists] = await Promise.all([
    everyPost(client),
    ...languageOptions.map((lang) => client.listSeries(lang)),
  ]);
  const entries: SitemapEntry[] = [];
  for (const post of all.map((item) => toPostSummary(item))) {
    if (post.seo.noindex || post.seo.canonicalUrl) continue;
    entries.push({
      path: post.canonicalPath,
      lastmod: (post.updatedAt ?? post.publishedAt).toISOString(),
    });
  }
  // A series has parts for every reader once it has parts in English or in any language.
  const series = [
    ...new Set(
      seriesLists
        .flat()
        .filter((item) => item.post_count > 0)
        .map((item) => item.slug),
    ),
  ];
  for (const ui of languages) {
    const posts = localizedPosts(all, contentLanguage(ui));
    if (posts.length === 0) continue;
    entries.push({ path: blogPath(ui) });
    for (const kind of kinds) {
      if (posts.some((post) => post.kind === kind)) entries.push({ path: kindPath(ui, kind) });
    }
    const topics = [...new Set(posts.flatMap((post) => post.topics.map((topic) => topic.slug)))];
    if (topics.length) entries.push({ path: topicsPath(ui) });
    for (const topic of topics.sort()) entries.push({ path: topicPath(ui, topic) });
    if (series.length) entries.push({ path: seriesIndexPath(ui) });
    for (const slug of series) entries.push({ path: seriesPath(ui, slug) });
  }
  return entries;
}

const escapeXml = (value: string) =>
  value.replace(
    /[<>&'"]/g,
    (char) => `&${{ '<': 'lt', '>': 'gt', '&': 'amp', "'": 'apos', '"': 'quot' }[char]};`,
  );

export function renderSitemap(origin: string, entries: SitemapEntry[]): string {
  const urls = entries
    .map(
      (entry) =>
        `<url><loc>${escapeXml(new URL(entry.path, origin).toString())}</loc>${
          entry.lastmod ? `<lastmod>${entry.lastmod}</lastmod>` : ''
        }</url>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
}
