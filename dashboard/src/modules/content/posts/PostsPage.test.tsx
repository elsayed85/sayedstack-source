import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useFakeContent } from '#test/msw/content';
import { renderApp } from '#test/render';
import { contentModule } from '..';

const open = (path = '/content/posts') =>
  renderApp({ modules: [contentModule], scopes: ['content:admin'], path });

describe('posts list', () => {
  it('lands on the posts list and invites the first post when there is none', async () => {
    useFakeContent();
    open('/');
    expect(await screen.findByText('No posts yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Write your first post' })).toHaveAttribute(
      'href',
      '/content/posts/new',
    );
  });

  it('loads every page of posts and shows their status, kind and language', async () => {
    const fake = useFakeContent();
    const topic = fake.addTopic('mcp', 'MCP');
    for (let i = 1; i <= 120; i++)
      fake.addPost({ title: `Post ${i}`, slug: `post-${i}`, topic_ids: [topic.id] });
    fake.addPost({ title: 'Intro to MCP', slug: 'mcp-intro', status: 'published', kind: 'note', lang: 'de' });
    open();
    const row = (await screen.findByText('Intro to MCP')).closest('tr') as HTMLElement;
    expect(within(row).getByText('Published')).toBeInTheDocument();
    expect(within(row).getByText('Note')).toBeInTheDocument();
    expect(within(row).getByText('DE')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /All\s*121/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Drafts\s*120/ })).toBeInTheDocument();
    expect(fake.calls.filter((c) => c.path === '/content/v1/admin/posts')).toHaveLength(2);
  });

  it('filters by typed text and keeps the filter in the address', async () => {
    const fake = useFakeContent();
    fake.addPost({ title: 'Intro to MCP', slug: 'mcp-intro' });
    fake.addPost({ title: 'Agent boundaries', slug: 'agent-boundaries' });
    const { router } = open();
    await screen.findByText('Agent boundaries');
    await userEvent.type(screen.getByRole('textbox', { name: 'Search posts' }), 'mcp');
    await waitFor(() => expect(screen.queryByText('Agent boundaries')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('?q=mcp');
  });

  it('says when nothing matches and clears the filters', async () => {
    const fake = useFakeContent();
    fake.addPost({ title: 'Intro to MCP', slug: 'mcp-intro' });
    open('/content/posts?q=zzz');
    expect(await screen.findByText('No posts match these filters')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Intro to MCP')).toBeInTheDocument();
  });

  it('opens a new post with N', async () => {
    useFakeContent();
    const { router } = open();
    await screen.findByText('No posts yet');
    await userEvent.keyboard('n');
    await waitFor(() => expect(router.state.location.pathname).toBe('/content/posts/new'));
  });

  it('shows the API problem when the list fails to load', async () => {
    const fake = useFakeContent();
    fake.failNext.set('GET /content/v1/admin/posts', {
      status: 403,
      body: {
        type: 'x/insufficient-scope',
        title: 'The access token lacks the required scope',
        status: 403,
        request_id: 'r1',
      },
    });
    open();
    expect(await screen.findByText('The access token lacks the required scope')).toBeInTheDocument();
    expect(screen.getByText('r1')).toBeInTheDocument();
  });
});
