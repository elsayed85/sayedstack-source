import { Button, HoverCard, List, Text } from '@mantine/core';
import { IconAlertCircle, IconRocket } from '@tabler/icons-react';
import { useEditor } from './context';

export function PublishButton({ onPublish, busy }: { onPublish: () => void; busy: boolean }) {
  const { draft, setTab } = useEditor();
  const errors = (draft.base?.checks ?? []).filter((c) => c.level === 'error');

  if (!draft.base) {
    return (
      <Button leftSection={<IconRocket size={16} />} disabled>
        Publish
      </Button>
    );
  }

  if (errors.length > 0) {
    return (
      <HoverCard width={320} position="bottom-end" shadow="md" openDelay={100}>
        <HoverCard.Target>
          <Button
            variant="light"
            color="orange"
            leftSection={<IconAlertCircle size={16} />}
            onClick={() => setTab('checks')}
          >
            Fix {errors.length} {errors.length === 1 ? 'issue' : 'issues'}
          </Button>
        </HoverCard.Target>
        <HoverCard.Dropdown>
          <Text size="sm" fw={600} mb={6}>
            Before publishing
          </Text>
          <List size="sm" spacing={4}>
            {errors.map((c) => (
              <List.Item key={c.code}>{c.message}</List.Item>
            ))}
          </List>
        </HoverCard.Dropdown>
      </HoverCard>
    );
  }

  return (
    <Button
      leftSection={<IconRocket size={16} />}
      onClick={onPublish}
      loading={busy}
      disabled={!draft.canSave}
    >
      Publish
    </Button>
  );
}
