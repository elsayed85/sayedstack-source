/**
 * Posts in the reader's language, falling back to English (ADR 0015). Posts that translate each other share
 * a `translation_key`; a post without one is a group of its own. A group shows as its version in the
 * reader's language, else its English version; a group with neither is left out.
 *
 * The merge runs on the site, over every published post: cheap while the blog has hundreds of posts. When it
 * outgrows that, Content can merge instead (`fallback` on `GET /posts`) and only this module changes.
 */
import type { ContentClient } from './client.ts';
import { blogPath, postPath, toPostSummary, type ApiPost, type PostSummary } from './mapping.ts';
import {
  contentLanguage,
  languageOptions,
  type ContentLanguage,
  type Language,
} from '../../i18n/routing.ts';

type PostRef = Pick<ApiPost, 'id' | 'lang' | 'slug' | 'translation_key'>;
export type TranslationGroup = Partial<Record<ContentLanguage, PostRef>>;

const groupKey = (post: PostRef) => post.translation_key ?? `id:${post.id}`;
const sameGroup = (a: PostRef, b: PostRef) => groupKey(a) === groupKey(b);
const newestFirst = (a: ApiPost, b: ApiPost) => b.published_at.localeCompare(a.published_at);

const inflight = new WeakMap<ContentClient, Promise<ApiPost[]>>();

/**
 * Every published post in every language. Requests that arrive while a read is running share it; nothing is
 * kept afterwards, so a publish shows on the next load (ADR 0013).
 */
export function everyPost(client: ContentClient): Promise<ApiPost[]> {
  let read = inflight.get(client);
  if (!read) {
    read = client.allPosts().finally(() => inflight.delete(client));
    inflight.set(client, read);
  }
  return read;
}

/** One post per translation group: the `lang` version, else English. Newest first. */
export function localizedPosts<T extends ApiPost>(posts: T[], lang: ContentLanguage): T[] {
  const groups = new Map<string, Partial<Record<ContentLanguage, T>>>();
  for (const post of posts) {
    const key = groupKey(post);
    const group = groups.get(key) ?? {};
    group[post.lang] = post;
    groups.set(key, group);
  }
  const picked: T[] = [];
  for (const group of groups.values()) {
    const post = group[lang] ?? group.en;
    if (post) picked.push(post);
  }
  return picked.sort(newestFirst);
}

/** Every post a reader of `lang` sees, newest first, with topic names in their language. */
export async function readerPosts(client: ContentClient, lang: Language): Promise<PostSummary[]> {
  const contentLang = contentLanguage(lang);
  const [all, topics] = await Promise.all([everyPost(client), client.listTopics(contentLang)]);
  const reader = { lang, topicNames: new Map(topics.map((topic) => [topic.slug, topic.name])) };
  return localizedPosts(all, contentLang).map((post) => toPostSummary(post, reader));
}

/** Where a reader of `lang` opens a post: posts live under the content language's prefix. */
export const readerPath = (lang: Language, post: Pick<ApiPost, 'lang' | 'slug'>) =>
  postPath(contentLanguage(lang), post.slug);

/** The versions of `post` in each language, found among `posts` (which need not include `post`). */
export function translationGroup(posts: PostRef[], post: PostRef): TranslationGroup {
  const group: TranslationGroup = {};
  if (post.translation_key) {
    for (const other of posts) if (sameGroup(other, post)) group[other.lang] = other;
  }
  group[post.lang] = post;
  return group;
}

/** hreflang alternates: real translations only, and only when there is more than one version. */
export function hreflangPaths(group: TranslationGroup): Partial<Record<Language, string>> {
  const paths: Partial<Record<Language, string>> = {};
  for (const lang of languageOptions) {
    const version = group[lang];
    if (version) paths[lang] = postPath(lang, version.slug);
  }
  return Object.keys(paths).length > 1 ? paths : {};
}

/** The language switcher: the translation, else the English version in that language, else the blog. */
export function switchPaths(group: TranslationGroup): Record<ContentLanguage, string> {
  return Object.fromEntries(
    languageOptions.map((lang) => {
      const version = group[lang] ?? group.en;
      return [lang, version ? postPath(lang, version.slug) : blogPath(lang)];
    }),
  ) as Record<ContentLanguage, string>;
}

/**
 * A series' parts for a reader: the English order with translations swapped in. A part that exists only in
 * the reader's language goes after the part before it in that language.
 */
export function mergeSeriesParts<T extends PostRef>(own: T[], english: T[]): T[] {
  if (english.length === 0 || own === english) return [...own];
  const parts: T[] = english.map((part) => own.find((item) => sameGroup(item, part)) ?? part);
  own.forEach((part, index) => {
    if (parts.includes(part)) return;
    const before = index > 0 ? parts.indexOf(own[index - 1]!) : -1;
    parts.splice(before + 1, 0, part);
  });
  return parts;
}
