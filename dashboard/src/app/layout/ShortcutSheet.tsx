import { Group, Modal, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { Shortcut, type DashboardModule } from '@/shell';

const GLOBAL = [
  { keys: 'mod+k', label: 'Search and commands', group: 'Everywhere' },
  { keys: '?', label: 'This list', group: 'Everywhere' },
];

export function ShortcutSheet({
  opened,
  onClose,
  modules,
}: {
  opened: boolean;
  onClose: () => void;
  modules: DashboardModule[];
}) {
  const all = [...GLOBAL, ...modules.flatMap((m) => m.shortcuts ?? [])];
  const groups = [...new Set(all.map((s) => s.group))];
  return (
    <Modal opened={opened} onClose={onClose} title="Keyboard shortcuts" size="lg">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
        {groups.map((group) => (
          <Stack key={group} gap={6}>
            <Title order={4}>{group}</Title>
            {all
              .filter((s) => s.group === group)
              .map((s) => (
                <Group key={s.keys + s.label} justify="space-between" wrap="nowrap">
                  <Text size="sm">{s.label}</Text>
                  <Group gap={4} wrap="nowrap">
                    {s.keys.split(' ').map((k) => (
                      <Shortcut key={k} keys={k} />
                    ))}
                  </Group>
                </Group>
              ))}
          </Stack>
        ))}
      </SimpleGrid>
    </Modal>
  );
}
