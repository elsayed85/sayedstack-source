import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { notifications } from '@mantine/notifications';
import { beforeEach, expect, it, vi } from 'vitest';
import { renderApp } from '#test/render';
import { useFakeAsk } from '#test/msw/ask';
import { askModule } from '../index';
import { keys } from '../api/keys';
import type { Thread } from '../api/types';

let fake: ReturnType<typeof useFakeAsk>;
beforeEach(() => {
  notifications.clean();
  fake = useFakeAsk();
  fake.seed();
  localStorage.clear();
});
const open = (path = '/ask/inbox/questions/q1') =>
  renderApp({ modules: [askModule], scopes: ['ask:admin', 'content:admin'], path });
async function write(text: string) {
  const editor = await screen.findByRole('textbox', { name: 'Reply text' });
  await userEvent.click(editor);
  await userEvent.keyboard(text);
}
it('answering a pending question shows it answered at once and moves selection to the next', async () => {
  const { router, queryClient } = open();
  await write('Put the retry boundary around the tool.');
  await userEvent.keyboard('{Control>}{Enter}{/Control}');
  await waitFor(() => expect(router.state.location.pathname).toContain('/q2'));
  expect(queryClient.getQueryData<Thread>(keys.thread('q1'))?.status).toBe('answered');
});
it('a failed answer rolls back and shows the problem', async () => {
  const { queryClient } = open();
  fake.failNext = true;
  await write('An answer that fails.');
  await userEvent.click(screen.getByRole('button', { name: 'Answer' }));
  expect(await screen.findByText(/Ask unavailable/)).toBeInTheDocument();
  await waitFor(() => expect(queryClient.getQueryData<Thread>(keys.thread('q1'))?.status).toBe('pending'));
});
it.each(['pending', 'open', 'answered', 'declined'] as const)(
  'deletes a %s question only after confirmation, without marking it as spam',
  async (status) => {
    fake.addThread('q1', { status, waiting: status === 'pending' || status === 'open' });
    const { router, queryClient } = open('/ask/inbox/questions/q1?status=all');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('dialog', { name: 'Delete this question?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(fake.calls.some((c) => c.method === 'DELETE')).toBe(false);
    expect(fake.threads.has('q1')).toBe(true);
    if (status === 'answered' || status === 'declined')
      expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete question' }));
    await waitFor(() => expect(fake.threads.has('q1')).toBe(false));
    expect(fake.calls).toContainEqual({ method: 'DELETE', path: '/ask/v1/admin/threads/q1' });
    expect(fake.calls.some((c) => c.path.endsWith('/spam'))).toBe(false);
    await waitFor(() => expect(router.state.location.pathname).toContain('/q2'));
    await waitFor(() => expect(queryClient.getQueryData(keys.thread('q1'))).toBeUndefined());
  },
);
it('a failed deletion restores the question and waiting count', async () => {
  const { router } = open();
  await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  fake.failNext = true;
  await userEvent.click(await screen.findByRole('button', { name: 'Delete question' }));
  expect(await screen.findByText(/Ask unavailable/)).toBeInTheDocument();
  await waitFor(() => expect(router.state.location.pathname).toContain('/q1'));
  expect(fake.threads.has('q1')).toBe(true);
  expect(await screen.findByRole('tab', { name: 'Questions 6' })).toBeInTheDocument();
});
it('can delete a work conversation after confirmation', async () => {
  const { router } = open('/ask/inbox/work/w1');
  await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Delete conversation' }));
  await waitFor(() => expect(fake.threads.has('w1')).toBe(false));
  await waitFor(() => expect(router.state.location.pathname).toContain('/w2'));
});
it('decline can be undone within 5 seconds and sends nothing', async () => {
  const user = userEvent.setup();
  open();
  await screen.findByRole('button', { name: 'Decline' });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  act(() => screen.getByRole('button', { name: 'Decline' }).click());
  await act(async () => {
    await Promise.resolve();
  });
  act(() => screen.getByRole('button', { name: 'Undo' }).click());
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5100);
  });
  vi.useRealTimers();
  expect(fake.calls.some((c) => c.path.endsWith('/decline'))).toBe(false);
  void user;
});
it('work thread shows the contact with a copy button', async () => {
  open('/ask/inbox/work/w1');
  expect(await screen.findByText('recruiter@example.com')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Copy contact' })).toBeInTheDocument();
});
it('post card links through /blog/p/{id} and says the answer appears under the post', async () => {
  open();
  expect(await screen.findByRole('link', { name: 'Agent boundaries' })).toHaveAttribute(
    'href',
    'https://sayedstack.com/blog/p/0193a000-0000-7000-8000-000000000001',
  );
  expect(screen.getByText('A public answer also appears under this post')).toBeInTheDocument();
});
it('shortcuts do nothing while typing in the reply box', async () => {
  const { router } = open();
  await write('jack');
  expect(router.state.location.pathname).toContain('/q1');
  expect(fake.calls.some((c) => c.method !== 'GET')).toBe(false);
});
