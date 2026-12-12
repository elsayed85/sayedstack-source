import type { Lang } from './api/types';

/** The post's address on the site (profile/src/lib/content/mapping.ts `postPath`). */
export function livePostUrl(siteUrl: string, lang: Lang, slug: string): string {
  const prefix = lang === 'en' ? '' : `/${lang}`;
  return `${siteUrl}${prefix}/blog/${encodeURIComponent(slug)}/`;
}
