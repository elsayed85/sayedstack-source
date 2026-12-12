import { Alert, Box, Text, Typography } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useMemo, useState, type ReactNode } from 'react';
import classes from './Editor.module.css';
import { renderPreview } from './renderMdx';

/** Debounced preview that keeps the last good render while the body doesn't parse. */
export function Preview({ body, title }: { body: string; title: string }) {
  const [debounced] = useDebouncedValue(body, 200);
  const result = useMemo(() => renderPreview(debounced), [debounced]);
  // Keep the last render that parsed while the author is mid-way through a component.
  const [lastGood, setLastGood] = useState<{ body: string; node: ReactNode } | null>(null);
  if ('node' in result && lastGood?.body !== debounced) setLastGood({ body: debounced, node: result.node });
  const node = 'node' in result ? result.node : lastGood?.node;

  return (
    <Box className={classes.preview}>
      {'error' in result && (
        <Alert
          color="orange"
          variant="light"
          icon={<IconAlertTriangle size={16} />}
          mb="sm"
          py={6}
          title="Preview paused"
        >
          <Text size="xs">
            {result.error.line ? `Line ${result.error.line}: ` : ''}
            {result.error.message}
          </Text>
        </Alert>
      )}
      <Typography>
        <h1 className={classes.previewTitle}>{title || 'Untitled'}</h1>
        {node}
      </Typography>
    </Box>
  );
}
