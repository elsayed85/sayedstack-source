import type { Thread, Topic, TopicIn } from '../src/modules/ask/api/types';
import { matchesFilters, type InboxFilters } from '../src/modules/ask/inbox/filters';

export class FakeAsk {
  threads = new Map<string, Thread>();
  topics = new Map<string, Topic>();
  failNext = false;
  calls: { method: string; path: string }[] = [];
  addThread(id: string, fields: Partial<Thread> = {}): Thread {
    const t: Thread = {
      id,
      kind: 'question',
      status: 'pending',
      is_work: false,
      work_purpose: null,
      work_company: null,
      title: `Question ${id.replace(/^q/, '')}`,
      excerpt: 'How should this work?',
      topic: null,
      post: null,
      like_count: 0,
      waiting: true,
      message_count: 1,
      asker: { kind: 'anonymous', name: null, login: null, picture: null, nickname: null },
      created_at: '2026-12-06T10:00:00Z',
      last_message_at: '2026-12-06T10:00:00Z',
      messages: [
        {
          author: 'asker',
          body: 'How should this work?',
          created_at: '2026-12-06T10:00:00Z',
          edited_at: null,
        },
      ],
      work: null,
      follows: null,
      show_identity: false,
      follows_id: null,
      ...fields,
    };
    this.threads.set(id, t);
    return t;
  }
  seed() {
    for (let n = 1; n <= 2; n++)
      this.addThread(`w${n}`, {
        title: `Work message ${n}`,
        kind: 'conversation',
        status: 'awaiting_owner',
        is_work: true,
        work_purpose: 'hiring',
        work_company: 'Fixture company',
        work: {
          purpose: 'hiring',
          name: 'Fixture recruiter',
          company: 'Fixture company',
          link: 'https://example.com/role',
          contact: 'recruiter@example.com',
        },
      });
    for (let n = 1; n <= 3; n++)
      this.addThread(`c${n}`, { title: `Conversation ${n}`, kind: 'conversation', status: 'awaiting_owner' });
    for (let n = 1; n <= 6; n++)
      this.addThread(
        `q${n}`,
        n === 1
          ? {
              post: {
                id: '0193a000-0000-7000-8000-000000000001',
                lang: 'en',
                slug: 'agent-boundaries',
                title: 'Agent boundaries',
              },
            }
          : {},
      );
  }
  handle(
    method: string,
    url: URL,
    body?: unknown,
  ): { status: number; body?: unknown; headers?: Record<string, string> } {
    const path = url.pathname;
    this.calls.push({ method, path });
    const problem = (status: number, title: string) => ({
      status,
      body: { type: 'about:blank', title, status },
    });
    if (this.failNext && method !== 'GET') {
      this.failNext = false;
      return problem(503, 'Ask unavailable');
    }
    if (path === '/ask/v1/admin/counts') {
      const waiting = [...this.threads.values()].filter((t) => t.waiting);
      return {
        status: 200,
        body: {
          work: waiting.filter((t) => t.is_work).length,
          conversations: waiting.filter((t) => t.kind === 'conversation' && !t.is_work).length,
          questions: waiting.filter((t) => t.kind === 'question').length,
        },
      };
    }
    if (path === '/ask/v1/admin/threads') {
      const q = url.searchParams;
      const f: InboxFilters = {
        tab: (q.get('tab') ?? 'questions') as InboxFilters['tab'],
        status: (q.get('status') as InboxFilters['status']) || undefined,
        about: (q.get('about') as InboxFilters['about']) || undefined,
        postId: q.get('post_id') || undefined,
        topicId: q.get('topic_id') || undefined,
        q: q.get('q') || undefined,
        sort: (q.get('sort') ?? 'activity') as InboxFilters['sort'],
      };
      return {
        status: 200,
        body: { items: [...this.threads.values()].filter((t) => matchesFilters(t, f)), next_cursor: null },
      };
    }
    const threadMatch = /^\/ask\/v1\/admin\/threads\/([^/]+)(?:\/([^/]+))?$/.exec(path);
    if (threadMatch) {
      const t = this.threads.get(threadMatch[1] ?? '');
      if (!t) return problem(404, 'Thread not found');
      const action = threadMatch[2];
      if (!action && method === 'GET') return { status: 200, body: structuredClone(t) };
      if (action === 'spam' || (!action && method === 'DELETE')) {
        this.threads.delete(t.id);
        return { status: 204 };
      }
      const data = body as { body?: string; post_id?: string | null; topic_id?: string | null };
      if (action === 'answer' || action === 'messages') {
        if (action === 'answer') t.messages = t.messages.filter((m) => m.author !== 'owner');
        t.messages.push({
          author: 'owner',
          body: data.body ?? '',
          created_at: new Date().toISOString(),
          edited_at: null,
        });
        t.status = action === 'answer' ? 'answered' : 'awaiting_asker';
        t.waiting = false;
      } else if (action === 'accept') {
        t.status = 'open';
        t.waiting = true;
      } else if (action === 'decline') {
        t.status = 'declined';
        t.waiting = false;
      } else if (action === 'close') {
        t.status = 'closed';
        t.waiting = false;
      } else if (action === 'post')
        t.post = data.post_id ? { id: data.post_id, lang: 'en', slug: 'post', title: 'Fixture post' } : null;
      else if (action === 'topic') {
        const topic = this.topics.get(data.topic_id ?? '');
        t.topic = topic
          ? { id: topic.id, slug: topic.slug, name: topic.translations.en?.name ?? topic.slug }
          : null;
      }
      return { status: 200, body: structuredClone(t) };
    }
    if (path === '/ask/v1/admin/topics' && method === 'GET')
      return { status: 200, body: [...this.topics.values()] };
    const topicMatch = /^\/ask\/v1\/admin\/topics\/([^/]+)$/.exec(path);
    if ((path === '/ask/v1/admin/topics' && method === 'POST') || (topicMatch && method === 'PUT')) {
      const data = body as TopicIn;
      const id = topicMatch?.[1] ?? `topic-${this.topics.size + 1}`;
      const t: Topic = {
        id,
        slug: data.slug,
        translations: Object.fromEntries(
          Object.entries(data.translations).map(([lang, value]) => [
            lang,
            { ...value, description: value.description ?? null },
          ]),
        ),
        question_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      this.topics.set(id, t);
      return { status: method === 'POST' ? 201 : 200, body: t };
    }
    if (topicMatch && method === 'DELETE') {
      const id = topicMatch[1] ?? '';
      if ([...this.threads.values()].some((t) => t.topic?.id === id)) return problem(409, 'Topic is in use');
      this.topics.delete(id);
      return { status: 204 };
    }
    return problem(404, 'Unknown Ask endpoint');
  }
}
