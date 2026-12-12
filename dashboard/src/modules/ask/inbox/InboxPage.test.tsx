import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it } from 'vitest';
import { renderApp } from '#test/render';
import { useFakeAsk } from '#test/msw/ask';
import { askModule } from '../index';

let fake: ReturnType<typeof useFakeAsk>;
beforeEach(() => {
  fake = useFakeAsk();
});
const renderInbox = (path = '/ask/inbox/work') =>
  renderApp({ modules: [askModule], scopes: ['ask:admin'], path });

it('lists the work tab first with counts on each tab', async () => {
  fake.seed();
  renderInbox();
  expect(await screen.findByRole('tab', { name: 'Work 2' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Conversations 3' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Questions 6' })).toBeInTheDocument();
  expect(await screen.findByText('Work message 1')).toBeInTheDocument();
});

it('filters by about-a-post and keeps the filter in the URL', async () => {
  fake.seed();
  const { router } = renderInbox('/ask/inbox/questions');
  await userEvent.selectOptions(screen.getByLabelText('About'), 'post');
  await waitFor(() => expect(router.state.location.search).toContain('about=post'));
  expect(await screen.findByText('Question 1')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText('Question 2')).not.toBeInTheDocument());
});

it('search narrows the list after typing (debounced)', async () => {
  fake.seed();
  renderInbox('/ask/inbox/questions');
  await userEvent.type(screen.getByLabelText('Search threads'), 'Question 2');
  expect(await screen.findByText('Question 2')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText('Question 1')).not.toBeInTheDocument());
});

it('j and k move the selection and Enter opens the thread', async () => {
  fake.seed();
  const { router } = renderInbox('/ask/inbox/questions');
  await screen.findByText('Question 1');
  await userEvent.keyboard('j{Enter}');
  await waitFor(() => expect(router.state.location.pathname).toContain('/questions/q2'));
});

it('empty tab shows an empty state, not a blank pane', async () => {
  renderInbox();
  expect(await screen.findByText('Nothing waiting here')).toBeInTheDocument();
});
