import { Button, Group, NativeSelect } from '@mantine/core';
import { modals } from '@mantine/modals';
import { useState } from 'react';
import type { Thread } from '../api/types';
import { useTopics } from '../api/hooks';
import { MovePostDialog } from './MovePostDialog';
export type ThreadActionName =
  | 'accept'
  | 'answer'
  | 'editAnswer'
  | 'reply'
  | 'decline'
  | 'close'
  | 'spam'
  | 'delete'
  | 'setTopic'
  | 'movePost';
function confirmDelete(thread: Thread, send: () => void) {
  const question = thread.kind === 'question';
  modals.openConfirmModal({
    title: question ? 'Delete this question?' : 'Delete this conversation?',
    children: question
      ? 'This permanently deletes the question, its answer and likes, and removes it from the Ask site and any linked post.'
      : 'This permanently deletes the conversation and all its messages, including any work contact details.',
    labels: { confirm: question ? 'Delete question' : 'Delete conversation', cancel: 'Cancel' },
    confirmProps: { color: 'red' },
    onConfirm: send,
  });
}
export function confirmSpam(send: () => void) {
  modals.openConfirmModal({
    title: 'Mark this thread as spam?',
    children: 'This deletes the thread and blocks its source IP hash for seven days.',
    labels: { confirm: 'Mark as spam', cancel: 'Cancel' },
    confirmProps: { color: 'red' },
    onConfirm: send,
  });
}
export function ThreadActions({
  thread: t,
  run,
  edit,
  busy,
}: {
  thread: Thread;
  run: (action: ThreadActionName, value?: string | null) => void;
  edit: () => void;
  busy: boolean;
}) {
  const topics = useTopics();
  const [moving, setMoving] = useState(false);
  return (
    <>
      <Group gap="xs">
        {t.status === 'pending' && (
          <Button size="xs" variant="light" disabled={busy} onClick={() => run('accept')}>
            Accept
          </Button>
        )}
        {t.kind === 'question' && ['pending', 'open'].includes(t.status) && (
          <Button size="xs" variant="subtle" disabled={busy} onClick={() => run('decline')}>
            Decline
          </Button>
        )}
        {t.kind === 'conversation' && t.status !== 'closed' && (
          <Button size="xs" variant="light" disabled={busy} onClick={() => run('close')}>
            Close
          </Button>
        )}
        {t.status === 'answered' && (
          <Button size="xs" variant="light" onClick={edit}>
            Edit answer
          </Button>
        )}
        <Button
          size="xs"
          color="red"
          variant="subtle"
          disabled={busy}
          onClick={() => confirmSpam(() => run('spam'))}
        >
          Spam
        </Button>
        <Button
          size="xs"
          color="red"
          variant="subtle"
          disabled={busy}
          onClick={() => confirmDelete(t, () => run('delete'))}
        >
          Delete
        </Button>
        <Button size="xs" variant="subtle" disabled={busy} onClick={() => setMoving(true)}>
          Move to post
        </Button>
        {t.kind === 'question' && (
          <NativeSelect
            aria-label="Assign topic"
            disabled={busy}
            value={t.topic?.id ?? ''}
            onChange={(e) => run('setTopic', e.target.value || null)}
            data={[
              { value: '', label: 'No topic' },
              ...(topics.data ?? []).map((topic) => ({
                value: topic.id,
                label: topic.translations.en?.name ?? topic.slug,
              })),
            ]}
          />
        )}
      </Group>
      <MovePostDialog opened={moving} close={() => setMoving(false)} save={(id) => run('movePost', id)} />
    </>
  );
}
