import { Stack } from '@mantine/core';
import type { ThreadSummary } from '../api/types';
import { ThreadRow } from './ThreadRow';
export function ThreadList({
  threads,
  selected,
  open,
  prefetch,
}: {
  threads: ThreadSummary[];
  selected?: string;
  open: (id: string) => void;
  prefetch: (id: string) => void;
}) {
  return (
    <Stack gap={0} aria-label="Threads">
      {threads.map((t) => (
        <ThreadRow
          key={t.id}
          thread={t}
          selected={t.id === selected}
          onOpen={() => open(t.id)}
          onPrefetch={() => prefetch(t.id)}
        />
      ))}
    </Stack>
  );
}
