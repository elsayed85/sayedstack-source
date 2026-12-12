import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPostQuestions, renderAnswer } from '../src/lib/ask/questions.ts';

test('post answers use all translation ids, most liked first, without caching', async () => {
  let seen = '';
  let options: RequestInit | undefined;
  const questions = [
    { id: 'q', status: 'answered', question: 'Why?', answer: { body: '**Because.**' } },
  ];
  const result = await loadPostQuestions(
    ['one', 'two', 'one'],
    'http://ask.test/ask/v1',
    async (url, init) => {
      seen = String(url);
      options = init;
      return Response.json({ items: questions });
    },
  );
  const url = new URL(seen);
  assert.deepEqual(url.searchParams.getAll('post_id'), ['one', 'two']);
  assert.equal(url.searchParams.get('status'), 'answered');
  assert.equal(url.searchParams.get('sort'), 'likes');
  assert.equal(url.searchParams.get('limit'), '20');
  assert.equal(options?.cache, 'no-store');
  assert.ok(options?.signal);
  assert.equal(result?.length, 1);
});

test('Ask errors omit the optional section without breaking the post', async () => {
  assert.equal(
    await loadPostQuestions(
      ['one'],
      'http://ask.test',
      async () => new Response('', { status: 503 }),
    ),
    null,
  );
  assert.equal(
    await loadPostQuestions(['one'], 'http://ask.test', async () => {
      throw new TypeError('offline');
    }),
    null,
  );
});

test('an answer renders safe Markdown with raw HTML and remote images disabled', () => {
  const html = renderAnswer(
    '**Hello**\n\n<script>bad()</script>\n\n[bad](javascript:alert(1))\n\n![tracking](https://example.com/pixel)',
  );
  assert.match(html, /<strong>Hello<\/strong>/);
  assert.doesNotMatch(html, /<script|javascript:|<img/);
});
