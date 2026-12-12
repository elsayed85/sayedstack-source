import { Button, Group, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
export class ActionUndone extends Error {}
/** The mutation stays pending during the undo window; its optimistic changes can be rolled back. */
export function useUndoable() {
  return (label: string): Promise<void> =>
    new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => {
        notifications.hide(id);
        resolve();
      }, 5000);
      notifications.show({
        id,
        title: label,
        autoClose: false,
        withCloseButton: false,
        message: (
          <Group justify="space-between">
            <Text size="sm">Sending in 5 seconds</Text>
            <Button
              variant="subtle"
              size="xs"
              onClick={() => {
                clearTimeout(timer);
                notifications.hide(id);
                reject(new ActionUndone());
              }}
            >
              Undo
            </Button>
          </Group>
        ),
      });
    });
}
