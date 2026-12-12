import { Anchor, Button, Group, Paper, Stack, Text } from '@mantine/core';
import { notifyProblem } from '@/shell';
import type { Thread } from '../api/types';
export function WorkCard({ thread }: { thread: Thread }) {
  const work = thread.work;
  if (!work) return null;
  return (
    <Paper withBorder p="md">
      <Stack gap="xs">
        <Text size="xs" c="dimmed">
          {work.purpose === 'hiring' ? 'HIRING' : 'FREELANCE'}
        </Text>
        <Text fw={600}>{[work.name, work.company].filter(Boolean).join(' · ') || 'Work conversation'}</Text>
        {work.link && (
          <Anchor href={work.link} target="_blank" rel="noopener noreferrer">
            Role or project
          </Anchor>
        )}
        {work.contact && (
          <Group>
            <Text size="sm">{work.contact}</Text>
            <Button
              size="xs"
              variant="subtle"
              onClick={() =>
                void navigator.clipboard
                  .writeText(work.contact ?? '')
                  .catch((e) => notifyProblem(e, 'Could not copy contact'))
              }
            >
              Copy contact
            </Button>
          </Group>
        )}
      </Stack>
    </Paper>
  );
}
