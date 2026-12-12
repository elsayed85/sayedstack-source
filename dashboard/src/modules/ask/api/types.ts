import type { components, paths } from './schema';
type Schemas = components['schemas'];
export type Thread = Schemas['AdminThreadOut'];
export type ThreadSummary = Schemas['AdminThreadSummaryOut'];
export type Topic = Schemas['AdminTopicOut'];
export type TopicIn = Schemas['TopicIn'];
export type Counts = Schemas['InboxCountsOut'];
export type InboxQuery = NonNullable<paths['/ask/v1/admin/threads']['get']['parameters']['query']>;
export type InboxPage = Schemas['PageOut_AdminThreadSummaryOut_'];
export const askerName = (thread: ThreadSummary) =>
  thread.asker.name || thread.asker.nickname || thread.asker.login || 'Anonymous';
