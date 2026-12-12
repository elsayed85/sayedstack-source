import { Group, Stack, Text, ThemeIcon, UnstyledButton } from '@mantine/core';
import { IconAlertCircle, IconAlertTriangle, IconCircleCheck } from '@tabler/icons-react';
import type { Check } from '../../api/types';
import { useEditor } from '../context';
import classes from '../Editor.module.css';

export function ChecksPanel() {
  const { draft, focusField } = useEditor();
  const checks = draft.base?.checks ?? [];
  const errors = checks.filter((c) => c.level === 'error');
  const warnings = checks.filter((c) => c.level === 'warning');

  if (!draft.base) {
    return (
      <Text size="sm" c="dimmed">
        The checklist appears once the draft is saved. Write a title to start.
      </Text>
    );
  }
  if (checks.length === 0) {
    return (
      <Group gap="xs">
        <IconCircleCheck size={18} color="var(--mantine-color-teal-6)" />
        <Text size="sm">Everything looks good.</Text>
      </Group>
    );
  }

  const item = (c: Check) => (
    <UnstyledButton key={c.code} className={classes.check} onClick={() => focusField(c.field)}>
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <ThemeIcon size={20} variant="light" color={c.level === 'error' ? 'red' : 'orange'} radius="xl">
          {c.level === 'error' ? <IconAlertCircle size={14} /> : <IconAlertTriangle size={14} />}
        </ThemeIcon>
        <Text size="sm">{c.message}</Text>
      </Group>
    </UnstyledButton>
  );

  return (
    <Stack gap="md">
      {errors.length > 0 && (
        <Stack gap={4}>
          <Text size="xs" fw={600} c="red" tt="uppercase">
            Blocks publishing
          </Text>
          {errors.map(item)}
        </Stack>
      )}
      {warnings.length > 0 && (
        <Stack gap={4}>
          <Text size="xs" fw={600} c="orange" tt="uppercase">
            Suggestions
          </Text>
          {warnings.map(item)}
        </Stack>
      )}
      <Text size="xs" c="dimmed">
        Content checks the post on every save. Click an item to go to its field.
      </Text>
    </Stack>
  );
}
