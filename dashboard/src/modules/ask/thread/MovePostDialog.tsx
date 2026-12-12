import { Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
export function MovePostDialog({
  opened,
  close,
  save,
}: {
  opened: boolean;
  close: () => void;
  save: (id: string | null) => void;
}) {
  const [id, setId] = useState('');
  return (
    <Modal opened={opened} onClose={close} title="Move to a post">
      <Stack>
        <Text size="sm" c="dimmed">
          Enter the stable Content post UUID, or detach this thread to make it general.
        </Text>
        <TextInput label="Post UUID" value={id} onChange={(e) => setId(e.target.value)} />
        <Group justify="space-between">
          <Button
            variant="subtle"
            onClick={() => {
              save(null);
              close();
            }}
          >
            Detach post
          </Button>
          <Button
            disabled={!/^[0-9a-f-]{36}$/i.test(id)}
            onClick={() => {
              save(id);
              close();
            }}
          >
            Move thread
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
