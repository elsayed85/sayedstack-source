import type { AdminPost, Lang, PostSummary } from '../api/types';
import { emptyForm, fromPost, type PostForm } from './form';

/**
 * A new post in `lang` that shares what translations share: kind, translation key, topics, tags, series,
 * cover and kind fields. Text fields start empty; the source stays visible beside the editor.
 */
export function translationDraft(source: AdminPost, lang: Lang, posts: PostSummary[]): PostForm {
  const shared = fromPost(source);
  let series = shared.series;
  if (series) {
    const taken = posts
      .filter((p) => p.lang === lang && p.series?.series_id === series?.series_id)
      .map((p) => p.series?.position ?? 0);
    if (taken.includes(series.position)) series = { ...series, position: Math.max(...taken) + 1 };
  }
  return {
    ...emptyForm(source.kind, lang),
    translation_key: source.translation_key ?? source.slug,
    tags: shared.tags,
    topic_ids: shared.topic_ids,
    cover: { ...shared.cover, alt: '', caption: '' },
    details: shared.details,
    series,
  };
}

/** Other-language versions of a post, by translation key. */
export function translationsOf(
  post: { id: string; translation_key: string | null },
  posts: PostSummary[],
): PostSummary[] {
  if (!post.translation_key) return [];
  return posts.filter((p) => p.translation_key === post.translation_key && p.id !== post.id);
}
