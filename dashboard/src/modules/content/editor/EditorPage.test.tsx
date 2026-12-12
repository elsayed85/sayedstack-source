import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { stashEdits } from '@/shell';
import { useFakeContent } from '#test/msw/content';
import { renderApp } from '#test/render';
import { contentModule } from '..';

const open = (path: string) => renderApp({ modules: [contentModule], scopes: ['content:admin'], path });
const writes = (fake: ReturnType<typeof useFakeContent>) =>
  fake.calls.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.path}`);
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

function readyPost(fake: ReturnType<typeof useFakeContent>, over = {}) {
  const topic = fake.addTopic('mcp', 'MCP');
  return fake.addPost({
    title: 'Intro to MCP',
    slug: 'intro-to-mcp',
    description: 'What an MCP server does and who calls it.',
    body_mdx: '## Hello\n\nText.',
    topic_ids: [topic.id],
    kind: 'note',
    ...over,
  });
}

describe('post editor', () => {
  it('creates the draft on its first autosave and moves to its address', async () => {
    const fake = useFakeContent();
    const { router } = open('/content/posts/new');
    const title = await screen.findByRole('textbox', { name: 'Title' });
    expect(title).toHaveFocus();
    await userEvent.type(title, 'Hello, MCP World!');
    expect(screen.getByRole('textbox', { name: 'Slug' })).toHaveValue('hello-mcp-world');
    expect(writes(fake)).toEqual([]);
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/content\/posts\/0190/), {
      timeout: 4000,
    });
    expect(writes(fake)).toEqual(['POST /content/v1/admin/posts']);
    expect(await screen.findByText('Saved')).toBeInTheDocument();
  });

  it('calls an untouched new post a new draft with nothing to save', async () => {
    useFakeContent();
    open('/content/posts/new');
    await screen.findByRole('textbox', { name: 'Title' });
    expect(screen.getByText('New draft')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Save/ })).toBeDisabled();
  });

  it('keeps an Arabic title’s slug empty, says why, and saves nothing', async () => {
    const fake = useFakeContent();
    open('/content/posts/new');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), 'مرحبا بالعالم');
    expect(screen.getByRole('textbox', { name: 'Slug' })).toHaveValue('');
    expect(screen.getByText(/Write the slug in Latin letters/)).toBeInTheDocument();
    await wait(2000);
    expect(writes(fake)).toEqual([]);
  });

  it('never autosaves a published post; saving is explicit', async () => {
    const fake = useFakeContent();
    const post = readyPost(fake, { status: 'published', published_at: '2026-12-01T00:00:00Z' });
    open(`/content/posts/${post.id}`);
    const title = await screen.findByRole('textbox', { name: 'Title' });
    await userEvent.type(title, '!');
    expect(await screen.findByText('Published · unsaved changes')).toBeInTheDocument();
    await wait(2000);
    expect(writes(fake)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: /Update live post/ }));
    await waitFor(() => expect(writes(fake)).toEqual([`PUT /content/v1/admin/posts/${post.id}`]));
  });

  it('saves with Ctrl/⌘+S', async () => {
    const fake = useFakeContent();
    const post = readyPost(fake, { status: 'published', published_at: '2026-12-01T00:00:00Z' });
    open(`/content/posts/${post.id}`);
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), '!');
    await userEvent.keyboard('{Control>}s{/Control}');
    await waitFor(() => expect(writes(fake)).toEqual([`PUT /content/v1/admin/posts/${post.id}`]));
  });

  it('stops on a revision conflict and lets me keep my version', async () => {
    const fake = useFakeContent();
    const post = readyPost(fake);
    open(`/content/posts/${post.id}`);
    const title = await screen.findByRole('textbox', { name: 'Title' });
    fake.posts.set(post.id, { ...post, revision: 5 });
    await userEvent.type(title, ' (draft)');
    const dialog = await screen.findByRole('dialog', {}, { timeout: 4000 });
    expect(within(dialog).getByText('This post changed somewhere else')).toBeInTheDocument();
    const before = writes(fake).length;
    await wait(2000);
    expect(writes(fake)).toHaveLength(before);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Overwrite with mine' }));
    await waitFor(() => expect(fake.posts.get(post.id)?.title).toBe('Intro to MCP (draft)'));
    expect(fake.calls.at(-1)?.body).toMatchObject({ revision: 5 });
  });

  it('takes me to the field a check is about', async () => {
    const fake = useFakeContent();
    const post = readyPost(fake, { title: 'A'.repeat(70), slug: 'long' });
    open(`/content/posts/${post.id}`);
    await userEvent.click(await screen.findByRole('tab', { name: /Checks/ }));
    await userEvent.click(screen.getByRole('button', { name: /Search results cut titles/ }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'SEO title' })).toHaveFocus());
  });

  it('blocks publishing while the checklist has errors and lists them', async () => {
    const fake = useFakeContent();
    const post = fake.addPost({ title: 'Bare', slug: 'bare', kind: 'note' });
    open(`/content/posts/${post.id}`);
    const button = await screen.findByRole('button', { name: /Fix 3 issues/ });
    await userEvent.hover(button);
    expect(
      await screen.findByText('Choose at least one topic so readers can find the post.'),
    ).toBeInTheDocument();
    await userEvent.click(button);
    expect(writes(fake)).toEqual([]);
  });

  it('publishes and links to the live post', async () => {
    const fake = useFakeContent();
    const post = readyPost(fake);
    open(`/content/posts/${post.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    const links = await screen.findAllByRole('link', { name: /View live/ });
    expect(links[0]).toHaveAttribute('href', 'https://site.test/blog/intro-to-mcp/');
    expect(fake.posts.get(post.id)?.status).toBe('published');
  });

  it('brings back edits stashed before signing in again', async () => {
    const fake = useFakeContent();
    const post = readyPost(fake);
    stashEdits(`post:${post.id}`, { title: 'Half-written title' });
    open(`/content/posts/${post.id}`);
    expect(await screen.findByText(/Restored your unsaved changes/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Half-written title');
  });

  it('starts a translation with the shared fields and links both posts by key', async () => {
    const fake = useFakeContent();
    const series = fake.addSeries('mcp-series', 'MCP series');
    const post = readyPost(fake, { series: { series_id: series.id, position: 1 }, tags: ['mcp'] });
    const { router } = open(`/content/posts/${post.id}`);
    await screen.findByRole('textbox', { name: 'Title' });
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Translate to German/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/content/posts/new'));
    expect(fake.posts.get(post.id)?.translation_key).toBe('intro-to-mcp');
    expect(await screen.findByText(/Translating from English/)).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Einführung in MCP');
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/content\/posts\/0190/), {
      timeout: 4000,
    });
    const created = [...fake.posts.values()].find((p) => p.lang === 'de');
    expect(created).toMatchObject({
      kind: 'note',
      translation_key: 'intro-to-mcp',
      topic_ids: post.topic_ids,
      tags: ['mcp'],
      series: { series_id: series.id, position: 1 },
    });
  });

  it('inserts an article component from the insert menu', async () => {
    const fake = useFakeContent();
    const post = readyPost(fake);
    open(`/content/posts/${post.id}`);
    await userEvent.click(await screen.findByRole('button', { name: /Insert block/ }));
    const search = await screen.findByRole('textbox', { name: 'Search blocks' });
    await userEvent.type(search, 'takeaw{Enter}');
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Body' }).textContent).toContain('<KeyTakeaways'),
    );
  });

  it('saves once and leaves when I navigate away from a dirty draft', async () => {
    const fake = useFakeContent();
    const post = readyPost(fake);
    const { router } = open(`/content/posts/${post.id}`);
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), '!');
    await userEvent.click(screen.getByRole('link', { name: 'All posts' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/content/posts'));
    await wait(300);
    expect(writes(fake)).toEqual([`PUT /content/v1/admin/posts/${post.id}`]);
  });

  it('starts a fresh post when I ask for a new one again after the first was created', async () => {
    const fake = useFakeContent();
    const { router } = open('/content/posts/new?kind=note');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Title' }), 'First');
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/content\/posts\/0190/), {
      timeout: 4000,
    });
    await act(() => router.navigate('/content/posts/new?kind=note'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/content/posts/new'));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue(''));
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Second');
    await waitFor(() => expect(fake.posts.size).toBe(2), { timeout: 4000 });
    expect(writes(fake)).toEqual(['POST /content/v1/admin/posts', 'POST /content/v1/admin/posts']);
  });

  it('keeps the editor when a background refresh of the posts fails', async () => {
    const fake = useFakeContent();
    const post = readyPost(fake);
    const { queryClient } = open(`/content/posts/new?from=${post.id}&lang=de`);
    const title = await screen.findByRole('textbox', { name: 'Title' });
    await userEvent.type(title, 'Einführung');
    fake.failNext.set('GET /content/v1/admin/posts', {
      status: 403,
      body: { type: 'about:blank', title: 'Forbidden', status: 403 },
    });
    await act(() => queryClient.refetchQueries({ queryKey: ['content', 'posts'] }));
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Einführung');
  });

  it('restores a stashed translation into the translation, not into the next new post', async () => {
    const fake = useFakeContent();
    const post = readyPost(fake);
    stashEdits(`post:new:from:${post.id}:ar`, { title: 'مقدمة' });
    const { router } = open(`/content/posts/new?from=${post.id}&lang=ar`);
    expect(await screen.findByText(/Restored your unsaved changes/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('مقدمة');
    await act(() => router.navigate('/content/posts/new'));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue(''));
    expect(screen.queryByText(/Restored your unsaved changes/)).not.toBeInTheDocument();
  });
});
