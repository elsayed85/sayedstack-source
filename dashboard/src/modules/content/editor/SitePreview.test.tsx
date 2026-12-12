import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useFakeContent } from '#test/msw/content';
import { renderApp } from '#test/render';
import { contentModule } from '..';

const open = (path: string) => renderApp({ modules: [contentModule], scopes: ['content:admin'], path });
const previewCalls = (fake: ReturnType<typeof useFakeContent>) =>
  fake.calls.filter((c) => c.path.includes('/previews')).map((c) => `${c.method} ${c.path}`);
const frame = () => screen.findByTitle('Site preview') as Promise<HTMLIFrameElement>;
function windowOf(iframe: HTMLIFrameElement): Window {
  if (!iframe.contentWindow) throw new Error('the frame has no window');
  return iframe.contentWindow;
}

async function openPreview(fake: ReturnType<typeof useFakeContent>, over = {}) {
  const post = fake.addPost({ title: 'Intro to MCP', slug: 'intro-to-mcp', body_mdx: '## Hello', ...over });
  open(`/content/posts/${post.id}`);
  await userEvent.click(await screen.findByRole('radio', { name: 'Preview' }));
  return post;
}

describe('site preview', () => {
  it('shows the draft in a frame of the real site', async () => {
    const fake = useFakeContent();
    const post = await openPreview(fake);

    const iframe = await frame();

    expect(iframe.src).toMatch(/^https:\/\/site\.test\/preview\/[\w-]{43}$/);
    expect(fake.calls.find((c) => c.method === 'POST' && c.path.endsWith('/previews'))?.body).toMatchObject({
      post_id: post.id,
      post: { title: 'Intro to MCP', slug: 'intro-to-mcp', body_mdx: '## Hello' },
    });
  });

  it('sends each change and tells the frame to reload', async () => {
    const fake = useFakeContent();
    await openPreview(fake);
    await frame();

    await userEvent.click(screen.getByRole('radio', { name: 'Write' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), '!');
    await userEvent.click(screen.getByRole('radio', { name: 'Preview' }));
    // The frame was mounted again when the preview came back; it has loaded before the change is sent.
    const again = await frame();
    fireEvent.load(again);
    const spy = vi.spyOn(windowOf(again), 'postMessage');

    await waitFor(() => expect(previewCalls(fake).filter((c) => c.startsWith('PUT'))).toHaveLength(1));
    expect(fake.calls.findLast((c) => c.method === 'PUT')?.body).toMatchObject({
      post: { title: 'Intro to MCP!' },
    });
    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith({ type: 'sayedstack:preview-refresh' }, 'https://site.test'),
    );
  });

  it('holds a change that lands while the frame is still reloading until it has loaded', async () => {
    const fake = useFakeContent();
    await openPreview(fake);
    const iframe = await frame();
    fireEvent.load(iframe);
    const post = vi.spyOn(windowOf(iframe), 'postMessage');
    const title = screen.getByRole('textbox', { name: 'Title' });
    const puts = () => previewCalls(fake).filter((c) => c.startsWith('PUT')).length;

    await userEvent.type(title, '!');
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    await userEvent.type(title, '?');
    await waitFor(() => expect(puts()).toBe(2));
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(post).toHaveBeenCalledTimes(1);

    fireEvent.load(iframe);

    expect(post).toHaveBeenCalledTimes(2);
  });

  it('starts a new preview when I come back to it after it expired', async () => {
    const fake = useFakeContent();
    await openPreview(fake);
    const first = (await frame()).src;
    await userEvent.click(screen.getByRole('radio', { name: 'Quick' }));
    fake.previews.clear();
    const later = Date.now() + 2 * 3600_000 + 1000;
    vi.spyOn(Date, 'now').mockReturnValue(later);

    await userEvent.click(screen.getByRole('radio', { name: 'Site' }));

    await waitFor(async () => expect((await frame()).src).not.toBe(first));
  });

  it('starts a new preview when the old one expired', async () => {
    const fake = useFakeContent();
    await openPreview(fake);
    const first = (await frame()).src;
    const id = first.split('/').pop() ?? '';
    fake.failNext.set(`PUT /content/v1/admin/previews/${id}`, {
      status: 404,
      body: {
        type: 'https://api.sayedstack.com/problems/preview-not-found',
        title: 'No such preview',
        status: 404,
      },
      headers: { 'content-type': 'application/problem+json' },
    });

    await userEvent.click(screen.getByRole('radio', { name: 'Write' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), '!');
    await userEvent.click(screen.getByRole('radio', { name: 'Preview' }));

    await waitFor(async () => expect((await frame()).src).not.toBe(first));
    expect(previewCalls(fake)).toEqual([
      'POST /content/v1/admin/previews',
      `PUT /content/v1/admin/previews/${id}`,
      'POST /content/v1/admin/previews',
    ]);
  });

  it('falls back to the quick preview when the site preview is unavailable', async () => {
    const fake = useFakeContent();
    fake.failNext.set('POST /content/v1/admin/previews', {
      status: 403,
      body: { type: 'https://api.sayedstack.com/problems/not-allowed', title: 'Not allowed', status: 403 },
      headers: { 'content-type': 'application/problem+json' },
    });
    await openPreview(fake);

    expect(await screen.findByText(/site preview isn’t available/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hello' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await frame()).toBeInTheDocument();
  });

  it('renders locally in quick mode without asking Content', async () => {
    const fake = useFakeContent();
    await openPreview(fake);
    await frame();
    const before = previewCalls(fake).length;

    await userEvent.click(screen.getByRole('radio', { name: 'Quick' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Write' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), '!');
    await userEvent.click(screen.getByRole('radio', { name: 'Preview' }));

    expect(screen.getByRole('heading', { name: 'Hello' })).toBeInTheDocument();
    expect(screen.queryByTitle('Site preview')).not.toBeInTheDocument();
    await act(() => new Promise((r) => setTimeout(r, 600)));
    expect(previewCalls(fake)).toHaveLength(before);
  });

  it('fits the page to the column by default, so its text stays readable', async () => {
    const fake = useFakeContent();
    await openPreview(fake);

    expect((await frame()).dataset.device).toBe('fit');
    await userEvent.click(screen.getByRole('radio', { name: 'Desktop' }));
    expect((await frame()).dataset.device).toBe('desktop');
  });

  it('shows the page at phone width', async () => {
    const fake = useFakeContent();
    await openPreview(fake);
    await frame();

    await userEvent.click(screen.getByRole('radio', { name: 'Phone' }));

    expect((await frame()).dataset.device).toBe('phone');
  });

  it('opens the preview in a new tab', async () => {
    const fake = useFakeContent();
    await openPreview(fake);
    const src = (await frame()).src;

    expect(screen.getByRole('link', { name: 'Open preview in a new tab' })).toHaveAttribute('href', src);
  });
});
