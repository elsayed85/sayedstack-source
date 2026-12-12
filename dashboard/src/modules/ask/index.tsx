import { IconInbox, IconTags } from '@tabler/icons-react';
import { Navigate } from 'react-router';
import type { DashboardModule } from '@/shell';
import { useCounts } from './api/hooks';
import { InboxPage } from './inbox/InboxPage';
import { TopicsPage } from './topics/TopicsPage';
import { keys } from './api/keys';
import type { InfiniteData } from '@tanstack/react-query';
import type { InboxPage as InboxPageData } from './api/types';
function useWaitingCount() {
  const { data } = useCounts();
  return data ? data.work + data.conversations + data.questions : undefined;
}
export const askModule: DashboardModule = {
  id: 'ask',
  label: 'Ask',
  scopes: ['ask:admin'],
  basePath: '/ask',
  home: '/ask/inbox/work',
  routes: [
    { index: true, element: <Navigate to="/ask/inbox/work" replace /> },
    { path: 'inbox', element: <Navigate to="/ask/inbox/work" replace /> },
    { path: 'inbox/:tab', element: <InboxPage /> },
    { path: 'inbox/:tab/:threadId', element: <InboxPage /> },
    { path: 'topics', element: <TopicsPage /> },
  ],
  commands: () => [
    { id: 'ask:inbox', label: 'Ask inbox', group: 'Ask', run: (ctx) => ctx.navigate('/ask/inbox/work') },
    { id: 'ask:work', label: 'Work messages', group: 'Ask', run: (ctx) => ctx.navigate('/ask/inbox/work') },
    {
      id: 'ask:topic',
      label: 'New Ask topic',
      group: 'Ask',
      run: (ctx) => ctx.navigate('/ask/topics?new=1'),
    },
  ],
  search: (query, ctx) => {
    const threads = ctx.queryClient
      .getQueriesData<InfiniteData<InboxPageData>>({ queryKey: keys.lists })
      .flatMap(([, data]) => data?.pages.flatMap((page) => page.items) ?? []);
    return [...new Map(threads.map((t) => [t.id, t])).values()]
      .filter((t) => (t.title ?? t.excerpt).toLowerCase().includes(query.toLowerCase()))
      .slice(0, 8)
      .map((t) => ({
        id: `ask:thread:${t.id}`,
        label: t.title ?? t.excerpt,
        group: 'Ask threads',
        run: (context) =>
          context.navigate(
            `/ask/inbox/${t.is_work ? 'work' : t.kind === 'question' ? 'questions' : 'conversations'}/${t.id}`,
          ),
      }));
  },
  nav: [
    { label: 'Inbox', path: '/ask/inbox', icon: IconInbox, useBadge: useWaitingCount },
    { label: 'Topics', path: '/ask/topics', icon: IconTags },
  ],
  shortcuts: [
    { keys: 'j k', label: 'Move down / up', group: 'Ask inbox' },
    { keys: 'enter', label: 'Open selected thread', group: 'Ask inbox' },
    { keys: 'r', label: 'Focus reply', group: 'Ask inbox' },
    { keys: 'a', label: 'Accept question', group: 'Ask inbox' },
    { keys: 'd', label: 'Decline question (undoable)', group: 'Ask inbox' },
    { keys: 'c', label: 'Close conversation (undoable)', group: 'Ask inbox' },
    { keys: 'e', label: 'Edit answer', group: 'Ask inbox' },
    { keys: 'x', label: 'Mark spam', group: 'Ask inbox' },
    { keys: '/', label: 'Search threads', group: 'Ask inbox' },
    { keys: 'mod+enter', label: 'Send answer or reply', group: 'Ask inbox' },
    { keys: 'escape', label: 'Back to list', group: 'Ask inbox' },
  ],
};
