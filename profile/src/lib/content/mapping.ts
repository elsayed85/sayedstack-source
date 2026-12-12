/**
 * Content API JSON → the site's view models. Every path the blog links to is built here, so routes and
 * links cannot drift apart. UI languages: `en`, `de`, `ar`, `ar-gulf`, `ar-eg`; content languages: `en`,
 * `de`, `ar` (the regional Arabic interfaces show Arabic content).
 */
import type { components } from './api-types.ts';
import {
  contentLanguage,
  localPath,
  type ContentLanguage,
  type Language,
} from '../../i18n/routing.ts';

type Schemas = components['schemas'];
export type ApiPost = Schemas['PublicPostOut'];
export type ApiPostDetail = Schemas['PublicPostDetailOut'];
export type ApiTerm = Schemas['PublicTermOut'];
export type ApiSeriesDetail = Schemas['SeriesDetailOut'];
export type Kind = Schemas['Kind'];

export const kinds = [
  'article',
  'note',
  'snippet',
  'talk',
  'link',
] as const satisfies readonly Kind[];
const kindSegments: Record<Kind, string> = {
  article: 'articles',
  note: 'notes',
  snippet: 'snippets',
  talk: 'talks',
  link: 'links',
};
/** Listing names under `/blog/` that are routes, not post slugs. */
export const reservedBlogSegments = new Set([...Object.values(kindSegments), 'topics', 'series']);

export function kindFromSegment(segment: string): Kind | undefined {
  return kinds.find((kind) => kindSegments[kind] === segment);
}

export const blogPath = (lang: Language) => localPath(lang, '/blog');
export const postPath = (lang: ContentLanguage, slug: string) =>
  localPath(lang, `/blog/${encodeURIComponent(slug)}`);
export const kindPath = (lang: Language, kind: Kind) =>
  localPath(lang, `/blog/${kindSegments[kind]}`);
export const topicsPath = (lang: Language) => localPath(lang, '/blog/topics');
export const topicPath = (lang: Language, slug: string) =>
  localPath(lang, `/blog/topics/${encodeURIComponent(slug)}`);
export const seriesIndexPath = (lang: Language) => localPath(lang, '/blog/series');
export const seriesPath = (lang: Language, slug: string) =>
  localPath(lang, `/blog/series/${encodeURIComponent(slug)}`);

export type TermLink = { slug: string; name: string; path: string };
export type Cover = { url: string; alt: string; credit: string | null; caption: string | null };
export type PostSeo = {
  title: string;
  description: string;
  /** The social image, else a raster cover, else null (the site default). */
  image: string | null;
  imageAlt: string | null;
  /** True when `image` is the SEO social image, which Content checks is 1200×630. */
  imageIsSocial: boolean;
  canonicalUrl: string | null;
  noindex: boolean;
};
export type PostDetails = {
  externalUrl: string | null;
  eventName: string | null;
  eventDate: string | null;
  slidesUrl: string | null;
  videoUrl: string | null;
};
export type PostSummary = {
  id: string;
  kind: Kind;
  lang: ContentLanguage;
  slug: string;
  /** Where the reader opens it: under the reader's language prefix (ADR 0015). */
  path: string;
  /** The post's own address, in its own language. */
  canonicalPath: string;
  /** True when the reader's language has no version of this post, so it shows in English. */
  fallback: boolean;
  translationKey: string | null;
  title: string;
  description: string;
  tags: string[];
  topics: TermLink[];
  cover: Cover | null;
  seo: PostSeo;
  details: PostDetails;
  readingMinutes: number;
  author: { name: string; login: string; picture: string | null };
  publishedAt: Date;
  /** Set only when the post changed on a later day than it was published. */
  updatedAt: Date | null;
};
export type SeriesNavigation = {
  slug: string;
  name: string;
  path: string;
  position: number;
  total: number;
  previous: { title: string; path: string } | null;
  next: { title: string; path: string } | null;
};
export type Post = PostSummary & {
  questionPostIds: string[];
  body: string;
  series: SeriesNavigation | null;
  related: PostSummary[];
};
export type Term = {
  slug: string;
  name: string;
  description: string;
  postCount: number;
  path: string;
};
export type SeriesDetail = {
  slug: string;
  name: string;
  description: string;
  path: string;
  parts: PostSummary[];
};

const day = (date: Date) => date.toISOString().slice(0, 10);
const isRaster = (url: string) => !/\.svg(?:[?#]|$)/i.test(url);

/**
 * Who reads the post: their interface language, and topic names in it (topic names are translated, so a
 * fallback post's topics show in the reader's language). Without a reader, the post's own language.
 */
export type Reader = { lang: Language; topicNames?: ReadonlyMap<string, string> };

export function toPostSummary(api: ApiPost, reader?: Reader): PostSummary {
  const lang = api.lang;
  const readerLang = reader?.lang ?? lang;
  const cover = api.cover
    ? {
        url: api.cover.url,
        alt: api.cover.alt,
        credit: api.cover.credit,
        caption: api.cover.caption,
      }
    : null;
  const socialImage = api.seo.social_image_url;
  const coverImage = cover && isRaster(cover.url) ? cover : null;
  const publishedAt = new Date(api.published_at);
  const updated = new Date(api.updated_at);
  return {
    id: api.id,
    kind: api.kind,
    lang,
    slug: api.slug,
    path: postPath(contentLanguage(readerLang), api.slug),
    canonicalPath: postPath(lang, api.slug),
    fallback: contentLanguage(readerLang) !== lang,
    translationKey: api.translation_key,
    title: api.title,
    description: api.description,
    tags: api.tags,
    topics: api.topics.map((topic) => ({
      slug: topic.slug,
      name: reader?.topicNames?.get(topic.slug) ?? topic.name,
      path: topicPath(readerLang, topic.slug),
    })),
    cover,
    seo: {
      title: api.seo.title,
      description: api.seo.description,
      image: socialImage ?? coverImage?.url ?? null,
      imageAlt: socialImage
        ? (api.seo.social_image_alt ?? api.description)
        : (coverImage?.alt ?? null),
      imageIsSocial: Boolean(socialImage),
      canonicalUrl: api.seo.canonical_url,
      noindex: api.seo.noindex,
    },
    details: {
      externalUrl: api.details.external_url,
      eventName: api.details.event_name,
      eventDate: api.details.event_date,
      slidesUrl: api.details.slides_url,
      videoUrl: api.details.video_url,
    },
    readingMinutes: api.reading_minutes,
    author: api.author,
    publishedAt,
    updatedAt: day(updated) > day(publishedAt) ? updated : null,
  };
}

export function toPost(api: ApiPostDetail, reader?: Reader): Post {
  const readerLang = reader?.lang ?? api.lang;
  const ref = (item: { slug: string; title: string } | null) =>
    item ? { title: item.title, path: postPath(contentLanguage(readerLang), item.slug) } : null;
  return {
    ...toPostSummary(api, reader),
    questionPostIds: [...new Set([api.id, ...api.translations.map((item) => item.id)])],
    body: api.body_mdx ?? '',
    series: api.series
      ? {
          slug: api.series.slug,
          name: api.series.name,
          path: seriesPath(readerLang, api.series.slug),
          position: api.series.position,
          total: api.series.total,
          previous: ref(api.series.previous),
          next: ref(api.series.next),
        }
      : null,
    related: api.related.map((item) => toPostSummary(item, reader)),
  };
}

export function toTerm(api: ApiTerm, lang: Language, type: 'topic' | 'series'): Term {
  return {
    slug: api.slug,
    name: api.name,
    description: api.description,
    postCount: api.post_count,
    path: type === 'topic' ? topicPath(lang, api.slug) : seriesPath(lang, api.slug),
  };
}

export function toSeries(
  api: ApiSeriesDetail,
  reader: Reader,
  parts: ApiPost[] = api.parts,
): SeriesDetail {
  return {
    slug: api.slug,
    name: api.name,
    description: api.description,
    path: seriesPath(reader.lang, api.slug),
    parts: parts.map((part) => toPostSummary(part, reader)),
  };
}
