import { Code, ScrollArea, Stack, Text, Title } from '@mantine/core';
import type { AdminPost } from '../../api/types';

/** The post being translated, read-only, beside the translation. */
export function SourcePanel({ source }: { source: AdminPost }) {
  return (
    <Stack gap="sm">
      <Text size="xs" c="dimmed">
        {source.lang.toUpperCase()} · {source.slug}
      </Text>
      <Title order={3}>{source.title}</Title>
      {source.description && <Text size="sm">{source.description}</Text>}
      <ScrollArea.Autosize mah="55vh">
        <Code block style={{ whiteSpace: 'pre-wrap' }}>
          {source.body_mdx || '(no body)'}
        </Code>
      </ScrollArea.Autosize>
    </Stack>
  );
}
