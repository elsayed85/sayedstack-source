import { KINDS, LANGS, type Kind, type Lang, type PostSummary } from '../api/types';

export type StatusFilter = 'all' | 'draft' | 'published';
export type PostFilters = {
  q: string;
  status: StatusFilter;
  kind: Kind | null;
  lang: Lang | null;
  topic: string | null;
};
export const NO_FILTERS: PostFilters = { q: '', status: 'all', kind: null, lang: null, topic: null };

function matches(p: PostSummary, f: PostFilters, withStatus: boolean): boolean {
  const q = f.q.trim().toLowerCase();
  if (q && !p.title.toLowerCase().includes(q) && !p.slug.includes(q)) return false;
  if (withStatus && f.status !== 'all' && p.status !== f.status) return false;
  if (f.kind && p.kind !== f.kind) return false;
  if (f.lang && p.lang !== f.lang) return false;
  if (f.topic && !p.topic_ids.includes(f.topic)) return false;
  return true;
}

export function filterPosts(posts: PostSummary[], f: PostFilters): PostSummary[] {
  return posts.filter((p) => matches(p, f, true)).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export function countByStatus(posts: PostSummary[], f: PostFilters): Record<StatusFilter, number> {
  const base = posts.filter((p) => matches(p, f, false));
  return {
    all: base.length,
    draft: base.filter((p) => p.status === 'draft').length,
    published: base.filter((p) => p.status === 'published').length,
  };
}

const oneOf = <T extends string>(values: readonly T[], value: string | null): T | null =>
  value !== null && (values as readonly string[]).includes(value) ? (value as T) : null;

export function filtersFromParams(params: URLSearchParams): PostFilters {
  return {
    q: params.get('q') ?? '',
    status: oneOf(['draft', 'published'] as const, params.get('status')) ?? 'all',
    kind: oneOf(KINDS, params.get('kind')),
    lang: oneOf(LANGS, params.get('lang')),
    topic: params.get('topic') || null,
  };
}

export function filtersToParams(f: PostFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (f.q) params.set('q', f.q);
  if (f.status !== 'all') params.set('status', f.status);
  if (f.kind) params.set('kind', f.kind);
  if (f.lang) params.set('lang', f.lang);
  if (f.topic) params.set('topic', f.topic);
  return params;
}

export const isFiltered = (f: PostFilters) => filtersToParams(f).toString() !== '';
