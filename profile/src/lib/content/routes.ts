/**
 * Decides what a `/blog/...` address shows and loads its data from Content (ADR 0013, 0014 routes):
 *
 *   /blog/                       every post          /blog/topics/          topics
 *   /blog/{articles|notes|...}/  one kind            /blog/topics/{slug}/   a topic's posts
 *   /blog/{slug}/                a post              /blog/series/          series
 *                                                    /blog/series/{slug}/   a series in order
 *
 * The same paths exist under every UI language prefix. Lists show each post in the reader's language, else
 * in English (ADR 0015); an English post opens under the reader's prefix with its English canonical. Regional
 * Arabic interfaces list Arabic posts; a regional address for a post redirects to the shared Arabic one.
 */
import type { ContentClient } from './client.ts';
import {
  everyPost,
  hreflangPaths,
  localizedPosts,
  mergeSeriesParts,
  switchPaths,
  translationGroup,
  type TranslationGroup,
} from './localize.ts';
import {
  kindFromSegment,
  postPath,
  seriesPath,
  toPost,
  toPostSummary,
  toSeries,
  toTerm,
  type ApiPost,
  type ApiPostDetail,
  type ApiTerm,
  type Kind,
  type Post,
  type PostSummary,
  type Reader,
  type SeriesDetail,
  type SeriesNavigation,
  type Term,
} from './mapping.ts';
import { contentLanguage, type ContentLanguage, type Language } from '../../i18n/routing.ts';

type Paged = { posts: PostSummary[]; page: number; totalPages: number };
type Navigation = { topics: Term[]; series: Term[] };

export type BlogRoute =
  | ({ type: 'listing'; listing: 'all' } & Paged & Navigation)
  | ({ type: 'listing'; listing: 'kind'; kind: Kind } & Paged & Navigation)
  | ({ type: 'listing'; listing: 'topic'; topic: Term } & Paged & Navigation)
  | { type: 'topics'; topics: Term[] }
  | { type: 'seriesIndex'; series: Term[] }
  | { type: 'series'; series: SeriesDetail }
  | {
      type: 'post';
      post: Post;
      /** The reader's language has no version, so the English post shows in their interface. */
      fallback: boolean;
      /** hreflang: real translations only. */
      alternates: Partial<Record<Language, string>>;
      /** The language switcher: translations, else the English post in that language. */
      switchPaths: Record<ContentLanguage, string>;
    }
  | { type: 'redirect'; location: string; status?: 302 }
  | { type: 'postGone' }
  | { type: 'notFound' };

export type RouteOptions = { page?: number; pageSize?: number };

const NOT_FOUND = { type: 'notFound' } as const;
const DEFAULT_PAGE_SIZE = 24;
const redirect = (location: string) => ({ type: 'redirect', location }) as const;

export async function loadBlogRoute(
  client: ContentClient,
  lang: Language,
  segments: string[],
  options: RouteOptions = {},
): Promise<BlogRoute> {
  const contentLang = contentLanguage(lang);
  const pageNumber = options.page ?? 1;
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
  const [first, second, ...rest] = segments;
  if (rest.length) return NOT_FOUND;
  if (first === 'p' && second !== undefined) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(second))
      return NOT_FOUND;
    const post = await client.getPostById(second);
    if (!post) return { type: 'postGone' };
    const versions = [post, ...post.translations];
    const target =
      versions.find((item) => item.lang === contentLang) ??
      versions.find((item) => item.lang === 'en') ??
      post;
    return { type: 'redirect', status: 302, location: postPath(target.lang, target.slug) };
  }

  const posts = () => everyPost(client).then((all) => localizedPosts(all, contentLang));
  const topicList = () => client.listTopics(contentLang);
  const reader = (topics?: ApiTerm[]): Reader => ({
    lang,
    topicNames: topics && new Map(topics.map((topic) => [topic.slug, topic.name])),
  });

  /** Topic names in the reader's language, counted over the posts the reader sees. */
  const topicTerms = (topics: ApiTerm[], list: ApiPost[]) => {
    const counts = new Map<string, number>();
    for (const post of list) {
      for (const topic of post.topics) counts.set(topic.slug, (counts.get(topic.slug) ?? 0) + 1);
    }
    return topics.map((topic) =>
      toTerm({ ...topic, post_count: counts.get(topic.slug) ?? 0 }, lang, 'topic'),
    );
  };

  /** Series in the reader's language. Parts fall back to English, so the larger count is the visible one. */
  const seriesTerms = async () => {
    const [own, english] = await Promise.all([
      client.listSeries(contentLang),
      contentLang === 'en' ? undefined : client.listSeries('en'),
    ]);
    return own.map((series) => {
      const fallback = english?.find((item) => item.slug === series.slug)?.post_count ?? 0;
      return toTerm(
        { ...series, post_count: Math.max(series.post_count, fallback) },
        lang,
        'series',
      );
    });
  };

  const listing = async (filter: (post: ApiPost) => boolean) => {
    const [list, topics, series] = await Promise.all([posts(), topicList(), seriesTerms()]);
    const matching = list.filter(filter);
    const totalPages = Math.max(1, Math.ceil(matching.length / pageSize));
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > totalPages)
      return undefined;
    const terms = topicTerms(topics, list);
    const shown = matching.slice((pageNumber - 1) * pageSize, pageNumber * pageSize);
    return {
      paged: {
        posts: shown.map((post) => toPostSummary(post, reader(topics))),
        page: pageNumber,
        totalPages,
      },
      navigation: {
        topics: terms.filter((term) => term.postCount > 0),
        series: series.filter((term) => term.postCount > 0),
      },
      terms,
    };
  };

  if (first === undefined) {
    const found = await listing(() => true);
    if (!found) return NOT_FOUND;
    return { type: 'listing', listing: 'all', ...found.paged, ...found.navigation };
  }

  if (first === 'topics') {
    if (second === undefined) {
      const [list, topics] = await Promise.all([posts(), topicList()]);
      return { type: 'topics', topics: topicTerms(topics, list) };
    }
    const found = await listing((post) => post.topics.some((topic) => topic.slug === second));
    const topic = found?.terms.find((term) => term.slug === second);
    if (!found || !topic) return NOT_FOUND;
    return { type: 'listing', listing: 'topic', topic, ...found.paged, ...found.navigation };
  }

  if (first === 'series') {
    if (second === undefined) return { type: 'seriesIndex', series: await seriesTerms() };
    const [own, english] = await Promise.all([
      client.getSeries(contentLang, second),
      contentLang === 'en' ? null : client.getSeries('en', second),
    ]);
    if (!own) return NOT_FOUND;
    const parts = english ? mergeSeriesParts(own.parts, english.parts) : own.parts;
    return { type: 'series', series: toSeries(own, reader(), parts) };
  }

  if (second !== undefined) return NOT_FOUND;

  const kind = kindFromSegment(first);
  if (kind) {
    const found = await listing((post) => post.kind === kind);
    if (!found) return NOT_FOUND;
    return { type: 'listing', listing: 'kind', kind, ...found.paged, ...found.navigation };
  }

  const own = await client.getPost(contentLang, first);
  if (own) {
    if (lang !== contentLang) return redirect(postPath(contentLang, own.slug));
    return postRoute(own, false);
  }
  if (contentLang === 'en') return NOT_FOUND;
  const english = await client.getPost('en', first);
  if (!english) return NOT_FOUND;
  const group = english.translation_key
    ? translationGroup(await everyPost(client), english)
    : undefined;
  const translation = group?.[contentLang];
  if (translation) return redirect(postPath(contentLang, translation.slug));
  if (lang !== contentLang) return redirect(postPath(contentLang, english.slug));
  return postRoute(english, true, group);

  async function postRoute(
    api: ApiPostDetail,
    fallback: boolean,
    known?: TranslationGroup,
  ): Promise<BlogRoute> {
    const [group, topics, series] = await Promise.all([
      known ??
        (api.translation_key
          ? everyPost(client).then((all) => translationGroup(all, api))
          : translationGroup([], api)),
      fallback ? topicList() : undefined,
      api.series && contentLang !== 'en' ? seriesNavigation(api) : undefined,
    ]);
    const post = toPost(api, reader(topics));
    if (series) post.series = series;
    return {
      type: 'post',
      post,
      fallback,
      alternates: fallback ? {} : hreflangPaths(group),
      switchPaths: switchPaths(group),
    };
  }

  /** Previous and next part among the parts the reader sees (their language, else English). */
  async function seriesNavigation(api: ApiPostDetail): Promise<SeriesNavigation | undefined> {
    const slug = api.series!.slug;
    const [own, english] = await Promise.all([
      client.getSeries(contentLang, slug),
      client.getSeries('en', slug),
    ]);
    const parts = mergeSeriesParts(own?.parts ?? [], english?.parts ?? []);
    const index = parts.findIndex((part) => part.id === api.id);
    if (index < 0) return undefined;
    const ref = (part: ApiPost | undefined) =>
      part ? { title: part.title, path: postPath(contentLang, part.slug) } : null;
    return {
      slug,
      name: own?.name ?? api.series!.name,
      path: seriesPath(lang, slug),
      position: index + 1,
      total: parts.length,
      previous: ref(parts[index - 1]),
      next: ref(parts[index + 1]),
    };
  }
}
