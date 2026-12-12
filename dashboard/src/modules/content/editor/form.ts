/**
 * The editor's form values and their mapping to Content's PostIn / PostReplaceIn. Inputs hold strings; the API
 * wants null for "not set", and only the kind-specific fields each kind allows (Content's KIND_FIELDS).
 */
import type { AdminPost, Kind, Lang, PostIn, PostReplaceIn } from '../api/types';

export type PostForm = {
  kind: Kind;
  lang: Lang;
  slug: string;
  title: string;
  description: string;
  body_mdx: string;
  translation_key: string;
  tags: string[];
  topic_ids: string[];
  cover: { url: string; alt: string; credit: string; caption: string };
  seo: {
    title: string;
    description: string;
    social_image_url: string;
    social_image_alt: string;
    canonical_url: string;
    noindex: boolean;
  };
  details: {
    external_url: string;
    event_name: string;
    event_date: string;
    slides_url: string;
    video_url: string;
  };
  series: { series_id: string; position: number } | null;
};

export type DetailField = keyof PostForm['details'];

export const KIND_FIELDS: Record<Kind, DetailField[]> = {
  article: [],
  note: [],
  snippet: [],
  talk: ['event_name', 'event_date', 'external_url', 'slides_url', 'video_url'],
  link: ['external_url'],
};

export const MAX = {
  title: 120,
  description: 300,
  tags: 10,
  tag: 40,
  topics: 3,
  seoTitle: 60,
  seoDescription: [70, 160] as const,
};

export function emptyForm(kind: Kind, lang: Lang): PostForm {
  return {
    kind,
    lang,
    slug: '',
    title: '',
    description: '',
    body_mdx: '',
    translation_key: '',
    tags: [],
    topic_ids: [],
    cover: { url: '', alt: '', credit: '', caption: '' },
    seo: {
      title: '',
      description: '',
      social_image_url: '',
      social_image_alt: '',
      canonical_url: '',
      noindex: false,
    },
    details: { external_url: '', event_name: '', event_date: '', slides_url: '', video_url: '' },
    series: null,
  };
}

const text = (v: string | null | undefined) => v ?? '';
const orNull = (v: string) => (v.trim() === '' ? null : v);

export function fromPost(post: AdminPost): PostForm {
  return {
    kind: post.kind,
    lang: post.lang,
    slug: post.slug,
    title: post.title,
    description: post.description,
    body_mdx: post.body_mdx,
    translation_key: text(post.translation_key),
    tags: [...post.tags],
    topic_ids: [...post.topic_ids],
    cover: {
      url: text(post.cover?.url),
      alt: text(post.cover?.alt),
      credit: text(post.cover?.credit),
      caption: text(post.cover?.caption),
    },
    seo: {
      title: text(post.seo.title),
      description: text(post.seo.description),
      social_image_url: text(post.seo.social_image_url),
      social_image_alt: text(post.seo.social_image_alt),
      canonical_url: text(post.seo.canonical_url),
      noindex: post.seo.noindex,
    },
    details: {
      external_url: text(post.details.external_url),
      event_name: text(post.details.event_name),
      event_date: text(post.details.event_date),
      slides_url: text(post.details.slides_url),
      video_url: text(post.details.video_url),
    },
    series: post.series ? { series_id: post.series.series_id, position: post.series.position } : null,
  };
}

export function toPostIn(f: PostForm): PostIn {
  const details: PostIn['details'] = {};
  for (const field of KIND_FIELDS[f.kind]) {
    const value = orNull(f.details[field]);
    if (value !== null) details[field] = value;
  }
  return {
    kind: f.kind,
    lang: f.lang,
    slug: f.slug.trim(),
    title: f.title,
    description: f.description,
    body_mdx: f.body_mdx,
    translation_key: orNull(f.translation_key),
    tags: f.tags,
    topic_ids: f.topic_ids,
    cover: f.cover.url.trim()
      ? {
          url: f.cover.url.trim(),
          alt: f.cover.alt,
          credit: orNull(f.cover.credit),
          caption: orNull(f.cover.caption),
        }
      : null,
    seo: {
      title: orNull(f.seo.title),
      description: orNull(f.seo.description),
      social_image_url: orNull(f.seo.social_image_url),
      social_image_alt: orNull(f.seo.social_image_alt),
      canonical_url: orNull(f.seo.canonical_url),
      noindex: f.seo.noindex,
    },
    details,
    series: f.series ? { series_id: f.series.series_id, position: f.series.position } : null,
  };
}

export function toReplaceIn(f: PostForm, revision: number): PostReplaceIn {
  return { ...toPostIn(f), revision };
}

/** A stable fingerprint of what would be sent, to tell saved from unsaved. */
export const fingerprint = (f: PostForm) => JSON.stringify(toPostIn(f));
