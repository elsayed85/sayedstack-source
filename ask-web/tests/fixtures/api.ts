import http from 'node:http';
import type { Thread, Question, Topic, CreateThread } from '../../src/lib/ask/client.ts';
export const QUESTION_ID = '0193a000-0000-7000-8000-000000000001';
const POST_ID = '0193a000-0000-7000-8000-000000000011';
const now = '2026-12-06T12:00:00Z';
type Stored = Thread & { member: boolean };
const threads = new Map<string, Stored>();
const keys = new Map<string, string>();
let sequence = 10;
let limited = false;
let likes = 0;
let liked = false;
const topic: Topic = {
  id: '0193a000-0000-7000-8000-000000000002',
  slug: 'engineering',
  name: 'Engineering',
  description: 'Engineering questions',
  question_count: 1,
};
const question = (): Question => ({
  id: QUESTION_ID,
  status: 'answered',
  title: 'A fixture question about retries',
  question: 'How should a tool handle an unknown result?',
  answer: {
    body: '**Use an idempotency key.**\n\n<script>alert("unsafe")</script>',
    answered_at: now,
    edited_at: null,
  },
  topic: { id: topic.id, slug: topic.slug, name: topic.name },
  post: { id: POST_ID, lang: 'en', slug: 'agent-boundaries', title: 'Tool boundaries' },
  like_count: likes,
  asker: null,
  follows_id: null,
  follow_up_count: 0,
  created_at: now,
});
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1:4351');
  res.setHeader('Access-Control-Allow-Origin', 'http://localhost:4322');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'content-type, authorization, x-ask-key');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  const send = (status: number, body?: unknown) => {
    res.writeHead(status, {
      'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json',
    });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  };
  if (req.method === 'OPTIONS') {
    send(204);
    return;
  }
  // Local previews are signed out; OAuth itself is intercepted in browser tests.
  if (url.pathname.startsWith('/auth/')) {
    req.resume();
    send(400, { error: 'invalid_grant' });
    return;
  }
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const data = raw ? JSON.parse(raw) : {};
  const path = url.pathname.replace('/ask/v1', '');
  const method = req.method;
  if (path === '/health') {
    send(200, { status: 'ok' });
    return;
  }
  if (path === '/__test/reset') {
    threads.clear();
    keys.clear();
    sequence = 10;
    limited = false;
    likes = 0;
    liked = false;
    send(204);
    return;
  }
  if (path === '/__test/limit') {
    limited = true;
    send(204);
    return;
  }
  if (path === '/__test/threads') {
    send(200, [...threads.values()]);
    return;
  }
  if (path === '/__test/reply') {
    const t = threads.get(data.id);
    if (t) {
      t.messages.push({ author: 'owner', body: data.body, created_at: now, edited_at: null });
      t.status = t.kind === 'question' ? 'answered' : 'awaiting_asker';
      t.has_unseen_reply = true;
    }
    send(204);
    return;
  }
  if (path === '/topics') {
    send(200, [topic]);
    return;
  }
  if (path === '/questions') {
    send(200, { items: [question()], next_cursor: null, total: 1 });
    return;
  }
  if (path === `/questions/${QUESTION_ID}`) {
    send(200, { ...question(), follow_ups: [] });
    return;
  }
  if (path === `/questions/${QUESTION_ID}/like`) {
    liked = method === 'PUT';
    likes = liked ? 1 : 0;
    send(200, { liked, like_count: likes });
    return;
  }
  if (path === '/me/likes') {
    send(200, { liked: liked ? [QUESTION_ID] : [] });
    return;
  }
  if (path === '/me/alerts') {
    send(200, {
      unseen: [...threads.values()].filter((t) => t.member && t.has_unseen_reply).length,
    });
    return;
  }
  if (path === '/threads' && method === 'POST') {
    if (limited) {
      send(429, {
        type: 'https://api.test/problems/rate-limit',
        title: 'Too many questions',
        status: 429,
      });
      return;
    }
    const payload = data as CreateThread;
    const id = `0193a000-0000-7000-8000-${String(++sequence).padStart(12, '0')}`;
    const member = !!req.headers.authorization;
    const t: Stored = {
      id,
      kind: payload.kind,
      status: payload.kind === 'question' ? 'pending' : 'awaiting_owner',
      title: payload.title ?? null,
      topic: null,
      post: null,
      work: payload.work
        ? {
            purpose: payload.work.purpose as 'hiring' | 'freelance',
            name: payload.work.name ?? null,
            company: payload.work.company ?? null,
            link: payload.work.link ?? null,
            contact: payload.work.contact ?? null,
          }
        : null,
      nickname: payload.nickname ?? null,
      show_identity: payload.show_identity ?? false,
      follows_id: payload.follows_id ?? null,
      messages: [{ author: 'asker', body: payload.body, created_at: now, edited_at: null }],
      created_at: now,
      updated_at: now,
      has_unseen_reply: false,
      member,
    };
    threads.set(id, t);
    const key = member ? null : `ask_rk_${String(sequence).padStart(43, 'a')}`;
    if (key) keys.set(key, id);
    send(201, { thread: t, return_key: key });
    return;
  }
  if (path === '/threads/mine') {
    send(200, { items: [...threads.values()].filter((t) => t.member), next_cursor: null });
    return;
  }
  const match = /^\/threads\/([^/]+)(?:\/([^/]+))?$/.exec(path);
  if (match) {
    const key = req.headers['x-ask-key'] as string | undefined;
    const id = match[1] === 'by-key' ? keys.get(key ?? '') : match[1];
    const t = threads.get(id ?? '');
    if (!t || (!(key && keys.get(key) === t.id) && !(req.headers.authorization && t.member))) {
      send(404, { type: 'about:blank', title: 'Thread not found', status: 404 });
      return;
    }
    if (method === 'DELETE') {
      threads.delete(t.id);
      send(204);
      return;
    }
    if (match[2] === 'claim') {
      t.member = true;
      if (key) keys.delete(key);
      send(200, t);
      return;
    }
    if (match[2] === 'seen') {
      t.has_unseen_reply = false;
      send(204);
      return;
    }
    if (match[2] === 'messages') {
      t.messages.push({ author: 'asker', body: data.body, created_at: now, edited_at: null });
      t.status = 'awaiting_owner';
      send(201, t);
      return;
    }
    if (method === 'PUT') {
      t.messages[0].body = data.body;
      t.title = data.title ?? null;
    }
    send(200, t);
    return;
  }
  send(404, { type: 'about:blank', title: 'Not found', status: 404 });
});
server.listen(4351, '127.0.0.1');
process.on('SIGTERM', () => server.close());
