import { Badge, Button, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { ErrorState, exactTime } from '@/shell';
import { useThread, useThreadAction } from '../api/hooks';
import { askerName } from '../api/types';
import { useInboxKeys } from '../inbox/useInboxKeys';
import { useDraft } from './useDraft';
import { ReplyBox } from './ReplyBox';
import { MessageList } from './MessageList';
import { PostCard } from './PostCard';
import { WorkCard } from './WorkCard';
import { ThreadActions, confirmSpam, type ThreadActionName } from './ThreadActions';
import { ActionUndone } from './useUndoable';
import classes from './ThreadView.module.css';

export function ThreadView({
  id,
  back,
  next,
  restore,
}: {
  id: string;
  back: () => void;
  next: () => void;
  restore: () => void;
}) {
  const query = useThread(id);
  const action = useThreadAction();
  const draft = useDraft(id);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState('');
  const thread = query.data;
  const edit = () => {
    setEditText(thread?.messages.find((m) => m.author === 'owner')?.body ?? '');
    setEditing(true);
  };
  const run = (name: ThreadActionName, value?: string | null) => {
    if (!thread || action.isPending) return;
    const leaves = ['answer', 'reply', 'decline', 'close', 'spam', 'delete'].includes(name);
    void action
      .run(thread, name, value)
      .then(() => {
        if (['answer', 'reply', 'editAnswer', 'delete'].includes(name)) {
          draft.clear();
          setEditing(false);
        }
      })
      .catch((error) => {
        if (leaves) restore();
        if (error instanceof ActionUndone) return; /* Hook reports the problem and retains the draft. */
      });
    if (leaves) next();
  };
  const focus = () => document.querySelector<HTMLElement>('[data-ask-reply] .cm-content')?.focus();
  useInboxKeys({
    r: focus,
    a: () => thread?.status === 'pending' && run('accept'),
    d: () => thread?.kind === 'question' && ['pending', 'open'].includes(thread.status) && run('decline'),
    c: () => thread?.kind === 'conversation' && thread.status !== 'closed' && run('close'),
    e: () => thread?.status === 'answered' && edit(),
    x: () => confirmSpam(() => run('spam')),
  });
  if (query.isPending)
    return (
      <Stack p="xl">
        <Loader size="sm" />
      </Stack>
    );
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (!thread) return null;
  const canReply = thread.kind === 'conversation' && thread.status !== 'closed';
  const canAnswer = thread.kind === 'question' && ['pending', 'open'].includes(thread.status);
  return (
    <Stack className={classes.thread} gap="xl">
      <div className={classes.header}>
        <Group justify="space-between" mb="sm">
          <Button variant="subtle" size="xs" onClick={back}>
            Back to list
          </Button>
          <Badge variant="light">{thread.status.replaceAll('_', ' ')}</Badge>
        </Group>
        <Title order={2} size="h3">
          {thread.title || thread.excerpt}
        </Title>
        <Text c="dimmed" size="xs" mt="xs">
          {askerName(thread)} · {exactTime(thread.created_at)}
        </Text>
      </div>
      <WorkCard thread={thread} />
      <PostCard thread={thread} />
      <ThreadActions thread={thread} run={run} edit={edit} busy={action.isPending} />
      <MessageList thread={thread} />
      {(canReply || canAnswer || editing) && (
        <ReplyBox
          text={editing ? editText : draft.text}
          setText={editing ? setEditText : draft.setText}
          submit={() =>
            run(editing ? 'editAnswer' : canReply ? 'reply' : 'answer', editing ? editText : draft.text)
          }
          label={editing ? 'Save answer' : canReply ? 'Reply' : 'Answer'}
          busy={action.isPending}
          cancel={editing ? () => setEditing(false) : undefined}
        />
      )}
    </Stack>
  );
}
