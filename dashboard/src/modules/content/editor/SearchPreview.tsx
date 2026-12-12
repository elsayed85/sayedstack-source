import { Paper, Stack, Text } from '@mantine/core';

/** Roughly how the post shows in a search result: URL, title cut near 60 characters, description near 160. */
export function SearchPreview({
  url,
  title,
  description,
}: {
  url: string;
  title: string;
  description: string;
}) {
  const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
  return (
    <Paper p="sm" radius="sm" aria-label="Search result preview">
      <Stack gap={2}>
        <Text size="xs" c="dimmed" truncate>
          {url
            .replace(/^https?:\/\//, '')
            .replace(/\/$/, '')
            .split('/')
            .join(' › ')}
        </Text>
        <Text size="md" c="blue.5" fw={500} lh={1.3}>
          {cut(title || 'Untitled', 60)}
        </Text>
        <Text size="sm" c="dimmed" lh={1.45}>
          {description ? cut(description, 160) : 'Add a description: search engines show it under the title.'}
        </Text>
      </Stack>
    </Paper>
  );
}
