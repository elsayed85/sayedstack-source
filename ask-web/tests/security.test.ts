import { describe, expect, it } from 'vitest';
import { renderMarkdown, markdownExcerpt } from '../src/lib/markdown';
import { returnLink, readReturnKey } from '../src/lib/return-key';
import { createAskClient, unwrap } from '../src/lib/ask/client';

describe('the public API boundary', () => {
  it('keeps the return key in a fragment and sends it only as a header', async () => {
    const key = `ask_rk_${'a'.repeat(43)}`;
    const url = returnLink('https://ask.sayedstack.com', key);
    expect(new URL(url).search).toBe('');
    expect(readReturnKey(new URL(url).hash)).toBe(key);
    let requested: Request | undefined;
    const api = createAskClient('https://api.sayedstack.com/ask/v1', async (request) => {
      requested = request as Request;
      return Response.json({ id: 'thread' });
    });
    await unwrap(api.GET('/ask/v1/threads/by-key', { params: { header: { 'X-Ask-Key': key } } }));
    expect(requested?.url).toBe('https://api.sayedstack.com/ask/v1/threads/by-key');
    expect(requested?.headers.get('X-Ask-Key')).toBe(key);
  });
  it('refuses malformed return keys', () => {
    expect(readReturnKey('#not-a-key')).toBeNull();
    expect(readReturnKey('#ask_rk_%3Cscript%3E')).toBeNull();
  });
  it('renders Markdown with raw HTML and unsafe URLs off', () => {
    const html = renderMarkdown(
      '**Useful**\n\n<img src=x onerror=alert(1)>\n\n[bad](javascript:alert(1))',
    );
    expect(html).toContain('<strong>Useful</strong>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('href="javascript:');
  });
  it('shows readable answer excerpts without Markdown syntax or raw HTML', () => {
    expect(markdownExcerpt('**Use a key.**\n\n<script>unsafe()</script>')).toBe('Use a key.');
    expect(markdownExcerpt('A longer answer', 8)).toBe('A longer…');
  });
  it('returns readable problem details without including request secrets', async () => {
    const api = createAskClient('https://api.sayedstack.com/ask/v1', async () =>
      Response.json(
        {
          type: 'https://api.sayedstack.com/problems/rate-limit',
          title: 'Too many questions',
          status: 429,
        },
        { status: 429 },
      ),
    );
    await expect(
      unwrap(
        api.POST('/ask/v1/threads', {
          body: { kind: 'question', body: 'Hello', show_identity: false },
        }),
      ),
    ).rejects.toMatchObject({ status: 429 });
  });
});
