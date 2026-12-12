import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useFakeContent } from '#test/msw/content';
import { renderApp } from '#test/render';
import { contentModule } from '..';

const open = (path: string) => renderApp({ modules: [contentModule], scopes: ['content:admin'], path });
const writes = (fake: ReturnType<typeof useFakeContent>) =>
  fake.calls.filter((c) => c.method !== 'GET').map((c) => ({ call: `${c.method} ${c.path}`, body: c.body }));

describe('topics', () => {
  it('creates a topic with just its English name and description, the slug following the name', async () => {
    const fake = useFakeContent();
    open('/content/topics');
    await userEvent.click(await screen.findByRole('button', { name: /New topic/ }));
    const drawer = await screen.findByRole('dialog');
    await userEvent.type(within(drawer).getByRole('textbox', { name: 'Name' }), 'Model Context Protocol');
    expect(within(drawer).getByRole('textbox', { name: 'Slug' })).toHaveValue('model-context-protocol');
    await userEvent.type(
      within(drawer).getByRole('textbox', { name: 'Description' }),
      'Servers, tools, clients.',
    );
    await userEvent.click(within(drawer).getByRole('button', { name: 'Create topic' }));
    await waitFor(() =>
      expect(writes(fake)).toEqual([
        {
          call: 'POST /content/v1/admin/topics',
          body: {
            slug: 'model-context-protocol',
            translations: { en: { name: 'Model Context Protocol', description: 'Servers, tools, clients.' } },
          },
        },
      ]),
    );
    expect(await screen.findByRole('row', { name: /Model Context Protocol/ })).toBeInTheDocument();
  });

  it('stops following the name once I edit the slug', async () => {
    useFakeContent();
    open('/content/topics');
    await userEvent.click(await screen.findByRole('button', { name: /New topic/ }));
    const drawer = await screen.findByRole('dialog');
    const slug = within(drawer).getByRole('textbox', { name: 'Slug' });
    await userEvent.type(within(drawer).getByRole('textbox', { name: 'Name' }), 'Agents');
    await userEvent.clear(slug);
    await userEvent.type(slug, 'ai-agents');
    await userEvent.type(within(drawer).getByRole('textbox', { name: 'Name' }), ' and tools');
    expect(slug).toHaveValue('ai-agents');
  });

  it('explains why a used topic can’t be deleted and links to its posts', async () => {
    const fake = useFakeContent();
    const topic = fake.addTopic('mcp', 'MCP');
    fake.addPost({ title: 'Intro', slug: 'intro', topic_ids: [topic.id] });
    open('/content/topics');
    expect(within(await screen.findByRole('row', { name: /MCP/ })).getByText('1 post')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('row', { name: /MCP/ }));
    const drawer = await screen.findByRole('dialog');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Delete topic' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Still used by posts')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show posts' })).toHaveAttribute(
      'href',
      `/content/posts?topic=${topic.id}`,
    );
  });
});

describe('series', () => {
  function seriesWithParts(fake: ReturnType<typeof useFakeContent>) {
    const series = fake.addSeries('mcp', 'MCP from scratch');
    const part = (title: string, position: number, lang: 'en' | 'de' = 'en') =>
      fake.addPost({
        title,
        slug: title.toLowerCase().replace(/\W+/g, '-'),
        lang,
        series: { series_id: series.id, position },
      });
    const parts = [part('Third', 3), part('First', 1), part('Second', 2), part('Erster', 1, 'de')];
    return { series, parts };
  }

  const titles = () => screen.getAllByRole('listitem').map((li) => within(li).getByRole('link').textContent);

  it('lists a series’ posts in one language in reading order', async () => {
    const fake = useFakeContent();
    const { series } = seriesWithParts(fake);
    open(`/content/series/${series.id}`);
    await screen.findByText('First');
    expect(titles()).toEqual(['First', 'Second', 'Third']);
    await userEvent.click(screen.getByRole('radio', { name: /German/ }));
    await waitFor(() => expect(titles()).toEqual(['Erster']));
  });

  it('moves a post down with Alt+↓ and saves the order at once', async () => {
    const fake = useFakeContent();
    const { series, parts } = seriesWithParts(fake);
    const [third, first, second] = parts.map((p) => p.id);
    open(`/content/series/${series.id}`);
    await screen.findByText('First');
    screen.getAllByRole('listitem')[0]?.focus();
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(titles()).toEqual(['Second', 'First', 'Third']);
    await waitFor(() =>
      expect(writes(fake)).toEqual([
        {
          call: `PUT /content/v1/admin/series/${series.id}/order`,
          body: { lang: 'en', post_ids: [second, first, third] },
        },
      ]),
    );
  });

  it('puts the order back and says why when saving it fails', async () => {
    const fake = useFakeContent();
    const { series } = seriesWithParts(fake);
    fake.failNext.set(`PUT /content/v1/admin/series/${series.id}/order`, {
      status: 422,
      body: {
        type: 'https://sayedstack.com/problems/series-order-mismatch',
        title: "The order doesn't match the series",
        status: 422,
        detail: 'List each post of the series in this language exactly once. Reload and try again.',
      },
    });
    open(`/content/series/${series.id}`);
    await screen.findByText('First');
    screen.getAllByRole('listitem')[0]?.focus();
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(await screen.findByText(/The order doesn't match the series/)).toBeInTheDocument();
    expect(titles()).toEqual(['First', 'Second', 'Third']);
  });

  it('starts a new post already in the series, as the next part', async () => {
    const fake = useFakeContent();
    const { series } = seriesWithParts(fake);
    const { router } = open(`/content/series/${series.id}`);
    await screen.findByText('First');
    await userEvent.click(screen.getByRole('link', { name: /New part/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/content/posts/new'));
    expect(router.state.location.search).toBe(`?series=${series.id}&lang=en`);
    await userEvent.click(await screen.findByRole('tab', { name: 'Post' }));
    expect(await screen.findByRole('textbox', { name: 'Part' })).toHaveValue('4');
  });

  it('opens a reordered post at its new revision, so saving it doesn’t conflict', async () => {
    const fake = useFakeContent();
    const { series, parts } = seriesWithParts(fake);
    const first = parts[1] as { id: string };
    const { router, queryClient } = open(`/content/series/${series.id}`);
    await screen.findByText('First');
    await queryClient.prefetchQuery({
      queryKey: ['content', 'post', first.id],
      queryFn: () => fake.posts.get(first.id),
    });
    screen.getAllByRole('listitem')[0]?.focus();
    await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
    await waitFor(() => expect(fake.posts.get(first.id)?.revision).toBe(2));
    await act(() => router.navigate(`/content/posts/${first.id}`));
    expect(await screen.findByRole('textbox', { name: 'Title' })).toHaveValue('First');
    await userEvent.keyboard('{Control>}s{/Control}');
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), '!');
    await userEvent.keyboard('{Control>}s{/Control}');
    await waitFor(() => expect(fake.posts.get(first.id)?.title).toBe('First!'));
    expect(screen.queryByText('This post changed somewhere else')).not.toBeInTheDocument();
  });
});
