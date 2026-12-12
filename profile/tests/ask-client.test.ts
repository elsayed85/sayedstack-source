import assert from 'node:assert/strict';
import test from 'node:test';
import { createPostThread, returnLink } from '../src/lib/ask/client.ts';

test('a public post question is created in Ask with the post context and honeypot', async () => {
  let request: { url: string; init: RequestInit } | undefined;
  const fetcher: typeof fetch = async (input, init) => {
    request = { url: String(input), init: init ?? {} };
    return Response.json(
      { thread: { id: 'thread-1' }, return_key: 'ask_rk_secret' },
      { status: 201 },
    );
  };

  const created = await createPostThread(fetcher, 'https://api.example/ask/v1/', {
    postId: '0193a000-0000-7000-8000-000000000001',
    body: 'Where would you put the retry boundary?',
    visibility: 'public',
    website: '',
  });

  assert.equal(request?.url, 'https://api.example/ask/v1/threads');
  assert.equal(request?.init.method, 'POST');
  assert.deepEqual(JSON.parse(String(request?.init.body)), {
    kind: 'question',
    body: 'Where would you put the retry boundary?',
    post_id: '0193a000-0000-7000-8000-000000000001',
    website: '',
  });
  assert.equal(created.returnKey, 'ask_rk_secret');
});

test('a private post question creates a conversation and surfaces Ask problem details', async () => {
  const requests: unknown[] = [];
  const ok: typeof fetch = async (_input, init) => {
    requests.push(JSON.parse(String(init?.body)));
    return Response.json(
      { thread: { id: 'thread-2' }, return_key: 'ask_rk_private' },
      { status: 201 },
    );
  };
  await createPostThread(ok, 'https://api.example/ask/v1', {
    postId: '0193a000-0000-7000-8000-000000000001',
    body: 'Can we discuss this privately?',
    visibility: 'private',
    website: '',
  });
  assert.equal((requests[0] as { kind: string }).kind, 'conversation');

  const limited: typeof fetch = async () =>
    Response.json(
      { type: 'https://api.example/problems/rate-limit', title: 'Too many questions' },
      { status: 429 },
    );
  await assert.rejects(
    createPostThread(limited, 'https://api.example/ask/v1', {
      postId: '0193a000-0000-7000-8000-000000000001',
      body: 'One more question',
      visibility: 'public',
      website: '',
    }),
    Object.assign(new Error('Too many questions'), {
      name: 'AskProblem',
      status: 429,
      type: 'https://api.example/problems/rate-limit',
    }),
  );
});

test('the return key stays in the URL fragment', () => {
  assert.equal(
    returnLink('https://ask.sayedstack.com/', 'ask_rk_a+b/c'),
    'https://ask.sayedstack.com/t#ask_rk_a%2Bb%2Fc',
  );
});
