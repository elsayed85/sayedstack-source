import { Paper, Stack, Text } from '@mantine/core';
import { exactTime } from '@/shell';
import type { Thread } from '../api/types';
import { renderMarkdown } from './renderMarkdown';
import classes from './ThreadView.module.css';
export function MessageList({ thread }: { thread: Thread }) {
  return (
    <Stack gap="md" aria-label="Messages">
      {thread.messages.map((message, i) => (
        <Paper key={i} p="md" withBorder className={classes.message} data-owner={message.author === 'owner'}>
          <Text size="xs" fw={600} c="dimmed" mb="xs">
            {message.author === 'owner' ? 'Sayed' : 'Asker'} · {exactTime(message.created_at)}
            {message.edited_at ? ' · edited' : ''}
          </Text>
          <div dir="auto" className={classes.markdown}>
            {renderMarkdown(message.body)}
          </div>
        </Paper>
      ))}
    </Stack>
  );
}
