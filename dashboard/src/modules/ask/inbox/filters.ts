import type { InboxQuery, ThreadSummary } from '../api/types';
export type Tab = 'work' | 'conversations' | 'questions';
export type InboxFilters = {
  tab: Tab;
  status?: NonNullable<InboxQuery['status']>;
  about?: 'post' | 'general';
  postId?: string;
  topicId?: string;
  q?: string;
  sort: 'activity' | 'age' | 'likes';
};
const statuses = [
  'waiting',
  'pending',
  'open',
  'answered',
  'declined',
  'awaiting_owner',
  'awaiting_asker',
  'closed',
] as const;
export function parseFilters(search: URLSearchParams, tab: string): InboxFilters {
  const status = statuses.find((s) => s === search.get('status')) ?? 'waiting';
  const about = search.get('about');
  const sort = search.get('sort');
  return {
    tab: tab === 'conversations' || tab === 'questions' ? tab : 'work',
    status: search.get('status') === 'all' ? undefined : status,
    ...(about === 'post' || about === 'general' ? { about } : {}),
    ...(search.get('postId') ? { postId: search.get('postId') ?? '' } : {}),
    ...(search.get('topicId') ? { topicId: search.get('topicId') ?? '' } : {}),
    ...(search.get('q') ? { q: (search.get('q') ?? '').slice(0, 200) } : {}),
    sort: sort === 'age' || sort === 'likes' ? sort : 'activity',
  };
}
export function toSearch(f: InboxFilters): string {
  const search = new URLSearchParams();
  search.set('status', f.status ?? 'all');
  for (const field of ['about', 'postId', 'topicId', 'q', 'sort'] as const)
    if (f[field]) search.set(field, f[field]);
  return search.toString();
}
export const tabOf = (t: ThreadSummary): Tab =>
  t.is_work ? 'work' : t.kind === 'conversation' ? 'conversations' : 'questions';
export function matchesFilters(t: ThreadSummary, f: InboxFilters): boolean {
  return (
    tabOf(t) === f.tab &&
    (!f.status || (f.status === 'waiting' ? t.waiting : t.status === f.status)) &&
    (!f.about || (f.about === 'post' ? !!t.post : !t.post)) &&
    (!f.postId || t.post?.id === f.postId) &&
    (!f.topicId || t.topic?.id === f.topicId) &&
    (!f.q || `${t.title} ${t.excerpt}`.toLowerCase().includes(f.q.toLowerCase()))
  );
}
