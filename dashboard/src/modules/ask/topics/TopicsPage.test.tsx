import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { renderApp } from '#test/render';
import { useFakeAsk } from '#test/msw/ask';
import { askModule } from '../index';
it('creates, renames and deletes a topic; in-use delete shows the problem', async () => {
  const fake = useFakeAsk();
  renderApp({ modules: [askModule], scopes: ['ask:admin'], path: '/ask/topics' });
  await userEvent.click(await screen.findByRole('button', { name: 'New Ask topic' }));
  await userEvent.type(await screen.findByLabelText(/^Slug/), 'agents');
  await userEvent.type(screen.getByLabelText(/^English name/), 'Agents');
  await userEvent.click(screen.getByRole('button', { name: 'Save topic' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Edit Agents' }));
  await userEvent.clear(await screen.findByLabelText(/^English name/));
  await userEvent.type(screen.getByLabelText(/^English name/), 'AI agents');
  await userEvent.click(screen.getByRole('button', { name: 'Save topic' }));
  await screen.findByRole('button', { name: 'Edit AI agents' });
  const topic = [...fake.topics.values()][0];
  if (!topic) throw new Error('Topic missing');
  fake.addThread('with-topic', { topic: { id: topic.id, slug: topic.slug, name: 'AI agents' } });
  await userEvent.click(screen.getByRole('button', { name: 'Delete AI agents' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Delete topic' }));
  expect(await screen.findByText(/Topic is in use/)).toBeInTheDocument();
  fake.threads.clear();
  await userEvent.click(screen.getByRole('button', { name: 'Delete AI agents' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Delete topic' }));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Edit AI agents' })).not.toBeInTheDocument(),
  );
});
