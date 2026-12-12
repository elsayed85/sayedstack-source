import type { Post } from './content/mapping';
import { site } from '../data/site';
import { copy, htmlLanguage, localPath, type Language } from '../i18n';

export type StructuredData = Record<string, unknown> | Record<string, unknown>[];

export function productionUrl(path = '/'): string | undefined {
  const origin = import.meta.env.PUBLIC_SITE_URL?.trim();
  return origin ? new URL(path, origin).toString() : undefined;
}

export function productionPageUrl(path: string): string | undefined {
  return productionUrl(path === '/' ? '/' : `${path.replace(/\/+$/, '')}/`);
}

function person(origin: string): Record<string, unknown> {
  return {
    '@type': 'Person',
    '@id': `${origin}/#person`,
    name: site.name,
    alternateName: ['Sayed Abdulrahman', 'Sayed'],
    url: `${origin}/`,
    image: [
      new URL(site.assets.portrait, origin).toString(),
      new URL(site.assets.logo, origin).toString(),
    ],
    jobTitle: 'Senior AI Agents & Backend Engineer',
    worksFor: { '@type': 'Organization', name: 'innoscripta SE' },
    sameAs: site.socials
      .filter((item) => item.href.startsWith('https://'))
      .map((item) => item.href),
  };
}

export function homeStructuredData(lang: Language): StructuredData | undefined {
  const pageUrl = productionPageUrl(localPath(lang));
  if (!pageUrl) return undefined;
  const origin = new URL(pageUrl).origin;
  return [
    { '@context': 'https://schema.org', ...person(origin) },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: site.name,
      url: `${origin}/`,
      inLanguage: ['en', 'de', 'ar', 'ar-EG'],
      publisher: { '@id': `${origin}/#person` },
      image: new URL(site.assets.socialPreview, origin).toString(),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      '@id': `${pageUrl}#profile`,
      url: pageUrl,
      inLanguage: htmlLanguage(lang),
      mainEntity: { '@id': `${origin}/#person` },
    },
  ];
}

export function articleStructuredData(post: Post, lang: Language): StructuredData | undefined {
  if (post.seo.noindex) return undefined;
  // A fallback page (an English post in another interface, ADR 0015) describes the English original.
  const pageUrl = productionPageUrl(post.canonicalPath);
  const blogUrl = productionPageUrl(localPath(lang, '/blog'));
  if (!pageUrl || !blogUrl) return undefined;
  const origin = new URL(pageUrl).origin;
  const image = new URL(post.seo.image ?? site.assets.socialPreview, origin).toString();
  return [
    {
      '@context': 'https://schema.org',
      '@type': post.kind === 'talk' ? 'Article' : 'BlogPosting',
      '@id': `${pageUrl}#article`,
      mainEntityOfPage: post.seo.canonicalUrl ?? pageUrl,
      headline: post.title,
      description: post.seo.description,
      inLanguage: post.lang,
      datePublished: post.publishedAt.toISOString(),
      dateModified: (post.updatedAt ?? post.publishedAt).toISOString(),
      author: { '@id': `${origin}/#person`, ...person(origin) },
      publisher: { '@id': `${origin}/#person` },
      image,
      ...(post.topics.length || post.tags.length
        ? { keywords: [...post.topics.map((topic) => topic.name), ...post.tags].join(', ') }
        : {}),
      ...(post.series
        ? { isPartOf: { '@type': 'CreativeWorkSeries', name: post.series.name } }
        : {}),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: copy[lang].nav.home,
          item: productionPageUrl(localPath(lang)),
        },
        { '@type': 'ListItem', position: 2, name: copy[lang].nav.blog, item: blogUrl },
        { '@type': 'ListItem', position: 3, name: post.title, item: pageUrl },
      ],
    },
  ];
}
