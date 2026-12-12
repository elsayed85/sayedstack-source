import type { InboxFilters } from '../inbox/filters';
export const keys = {
  all: ['ask'] as const,
  lists: ['ask', 'inbox'] as const,
  inbox: (filters: InboxFilters) => ['ask', 'inbox', filters] as const,
  counts: ['ask', 'counts'] as const,
  thread: (id: string) => ['ask', 'thread', id] as const,
  topics: ['ask', 'topics'] as const,
};
