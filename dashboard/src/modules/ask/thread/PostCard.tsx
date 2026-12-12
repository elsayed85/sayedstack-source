import { Anchor, Group, Paper, Stack, Text } from '@mantine/core';
import { Link } from 'react-router';
import { useShell } from '@/shell';
import type { Thread } from '../api/types';
export function PostCard({ thread }: { thread: Thread }) {
  const { session } = useShell();
  if (!thread.post) return null;
  return (
    <Paper withBorder p="md">
      <Stack gap={5}>
        <Text size="xs" c="dimmed">
          ABOUT A POST
        </Text>
        <Group justify="space-between">
          <Anchor
            href={`https://sayedstack.com/blog/p/${thread.post.id}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {thread.post.title}
          </Anchor>
          {session.scopes().includes('content:admin') && (
            <Anchor component={Link} to={`/content/posts/${thread.post.id}`} size="xs">
              Edit post
            </Anchor>
          )}
        </Group>
        {thread.kind === 'question' && (
          <Text size="xs" c="dimmed">
            A public answer also appears under this post
          </Text>
        )}
      </Stack>
    </Paper>
  );
}
