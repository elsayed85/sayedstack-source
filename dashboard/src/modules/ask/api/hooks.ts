import {
  useInfiniteQuery,
  useMutation,
  useIsMutating,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { notifyProblem, unwrap } from '@/shell';
import { useAskApi, type AskApi } from './client';
import { keys } from './keys';
import { matchesFilters, tabOf, type InboxFilters } from '../inbox/filters';
import type { Counts, InboxPage, Thread, Topic } from './types';
import type { ThreadActionName } from '../thread/ThreadActions';
import { ActionUndone, useUndoable } from '../thread/useUndoable';

const mutationKey = ['ask', 'action'];
type Action = { thread: Thread; action: ThreadActionName; value?: string | null };

function optimisticThread({ thread, action, value }: Action): Thread {
  const next = structuredClone(thread);
  if (action === 'answer' || action === 'editAnswer' || action === 'reply') {
    if (action !== 'reply') next.messages = next.messages.filter((m) => m.author !== 'owner');
    next.messages.push({
      author: 'owner',
      body: value ?? '',
      created_at: new Date().toISOString(),
      edited_at: null,
    });
    next.status = action === 'reply' ? 'awaiting_asker' : 'answered';
    next.waiting = false;
  }
  if (action === 'accept') next.status = 'open';
  if (action === 'close') {
    next.status = 'closed';
    next.waiting = false;
  }
  if (action === 'decline' || action === 'spam' || action === 'delete') {
    next.status = 'declined';
    next.waiting = false;
  }
  if (action === 'movePost')
    next.post = value ? { id: value, lang: 'en', title: 'Updating post…', slug: '' } : null;
  return next;
}

export function useThreadAction() {
  const pending = useIsMutating({ mutationKey });
  const api = useAskApi();
  const qc = useQueryClient();
  const undoable = useUndoable();
  const mutation = useMutation({
    mutationKey,
    mutationFn: async ({ thread, action, value }: Action) => {
      if (['decline', 'close', 'spam'].includes(action))
        await undoable(
          action === 'spam'
            ? 'Thread marked as spam'
            : action === 'close'
              ? 'Conversation closed'
              : 'Question declined',
        );
      const params = { path: { thread_id: thread.id } };
      switch (action) {
        case 'accept':
          return unwrap(api.POST('/ask/v1/admin/threads/{thread_id}/accept', { params }));
        case 'decline':
          return unwrap(api.POST('/ask/v1/admin/threads/{thread_id}/decline', { params }));
        case 'close':
          return unwrap(api.POST('/ask/v1/admin/threads/{thread_id}/close', { params }));
        case 'spam':
          await unwrap(api.POST('/ask/v1/admin/threads/{thread_id}/spam', { params }));
          return null;
        case 'delete':
          await unwrap(api.DELETE('/ask/v1/admin/threads/{thread_id}', { params }));
          return null;
        case 'answer':
          return unwrap(
            api.POST('/ask/v1/admin/threads/{thread_id}/answer', { params, body: { body: value ?? '' } }),
          );
        case 'editAnswer':
          return unwrap(
            api.PUT('/ask/v1/admin/threads/{thread_id}/answer', { params, body: { body: value ?? '' } }),
          );
        case 'reply':
          return unwrap(
            api.POST('/ask/v1/admin/threads/{thread_id}/messages', { params, body: { body: value ?? '' } }),
          );
        case 'setTopic':
          return unwrap(
            api.PUT('/ask/v1/admin/threads/{thread_id}/topic', { params, body: { topic_id: value ?? null } }),
          );
        case 'movePost':
          return unwrap(
            api.PUT('/ask/v1/admin/threads/{thread_id}/post', { params, body: { post_id: value ?? null } }),
          );
      }
    },
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: keys.all });
      const snapshots = qc.getQueriesData({ queryKey: keys.all });
      const next = optimisticThread(input);
      if (input.action === 'setTopic') {
        const topic = qc.getQueryData<Topic[]>(keys.topics)?.find((t) => t.id === input.value);
        next.topic = topic
          ? { id: topic.id, slug: topic.slug, name: topic.translations.en?.name ?? topic.slug }
          : null;
      }
      qc.setQueryData(keys.thread(next.id), next);
      for (const [key, list] of qc.getQueriesData<InfiniteData<InboxPage>>({ queryKey: keys.lists })) {
        if (!list) continue;
        const filters = key[2] as InboxFilters;
        qc.setQueryData(key, {
          ...list,
          pages: list.pages.map((page) => ({
            ...page,
            items: page.items.flatMap((t) =>
              t.id !== next.id
                ? [t]
                : !['spam', 'delete'].includes(input.action) && matchesFilters(next, filters)
                  ? [next]
                  : [],
            ),
          })),
        });
      }
      if (input.thread.waiting && !next.waiting)
        qc.setQueryData<Counts>(keys.counts, (counts) =>
          counts ? { ...counts, [tabOf(next)]: Math.max(0, counts[tabOf(next)] - 1) } : counts,
        );
      return { snapshots };
    },
    onSuccess: (thread, input) => {
      if (thread) qc.setQueryData(keys.thread(thread.id), thread);
      else qc.removeQueries({ queryKey: keys.thread(input.thread.id) });
    },
    onError: (error, _input, context) => {
      for (const [key, data] of context?.snapshots ?? []) qc.setQueryData(key, data);
      if (!(error instanceof ActionUndone)) notifyProblem(error, "Couldn't update thread");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.all });
    },
  });
  const run = (thread: Thread, action: ThreadActionName, value?: string | null) => {
    if (qc.isMutating({ mutationKey }))
      return Promise.reject(new Error('Wait for the current Ask action to finish.'));
    return mutation.mutateAsync({ thread, action, value });
  };
  return {
    ...mutation,
    isPending: pending > 0,
    run,
    accept: (thread: Thread) => run(thread, 'accept'),
    answer: (thread: Thread, body: string) => run(thread, 'answer', body),
    editAnswer: (thread: Thread, body: string) => run(thread, 'editAnswer', body),
    reply: (thread: Thread, body: string) => run(thread, 'reply', body),
    decline: (thread: Thread) => run(thread, 'decline'),
    close: (thread: Thread) => run(thread, 'close'),
    spam: (thread: Thread) => run(thread, 'spam'),
    setTopic: (thread: Thread, id: string | null) => run(thread, 'setTopic', id),
    movePost: (thread: Thread, id: string | null) => run(thread, 'movePost', id),
  };
}

export function useInbox(filters: InboxFilters) {
  const api = useAskApi();
  return useInfiniteQuery({
    queryKey: keys.inbox(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/ask/v1/admin/threads', {
          params: {
            query: {
              tab: filters.tab,
              status: filters.status,
              about: filters.about,
              post_id: filters.postId,
              topic_id: filters.topicId,
              q: filters.q,
              sort: filters.sort,
              cursor: pageParam,
              limit: 30,
            },
          },
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
}
export function useCounts() {
  const api = useAskApi();
  return useQuery({
    queryKey: keys.counts,
    queryFn: () => unwrap(api.GET('/ask/v1/admin/counts')),
    refetchInterval: 30_000,
  });
}
export function useThread(id?: string) {
  const api = useAskApi();
  return useQuery({
    queryKey: keys.thread(id ?? ''),
    enabled: !!id,
    queryFn: () =>
      unwrap(api.GET('/ask/v1/admin/threads/{thread_id}', { params: { path: { thread_id: id ?? '' } } })),
  });
}
export function prefetchThread(qc: QueryClient, api: AskApi, id: string) {
  void qc.prefetchQuery({
    queryKey: keys.thread(id),
    staleTime: 30_000,
    queryFn: () =>
      unwrap(api.GET('/ask/v1/admin/threads/{thread_id}', { params: { path: { thread_id: id } } })),
  });
}
export function useTopics() {
  const api = useAskApi();
  return useQuery({ queryKey: keys.topics, queryFn: () => unwrap(api.GET('/ask/v1/admin/topics')) });
}
