import { Button, Group, Modal, Text } from '@mantine/core';
import { useState } from 'react';
import { notifyProblem, unwrap } from '@/shell';
import { useContentApi } from '../api/client';
import { useEditor } from './context';

/** A save hit a newer revision: choose which version wins. Autosave waits until then. */
export function ConflictDialog() {
  const { draft } = useEditor();
  const api = useContentApi();
  const [busy, setBusy] = useState<'load' | 'keep' | null>(null);
  const id = draft.base?.id;

  const loadLatest = async () => {
    if (!id) return;
    setBusy('load');
    try {
      draft.reset(
        await unwrap(api.GET('/content/v1/admin/posts/{post_id}', { params: { path: { post_id: id } } })),
      );
    } catch (e) {
      notifyProblem(e, "Couldn't load the latest version");
    } finally {
      setBusy(null);
    }
  };

  const keepMine = async () => {
    setBusy('keep');
    await draft.save(draft.conflict ?? undefined);
    setBusy(null);
  };

  return (
    <Modal
      opened={draft.conflict !== null}
      onClose={() => undefined}
      withCloseButton={false}
      closeOnClickOutside={false}
      title="This post changed somewhere else"
    >
      <Text size="sm" mb="md">
        Another tab or window saved this post after you opened it. Load the latest version (your unsaved edits
        here are dropped), or overwrite it with what you see here.
      </Text>
      <Group justify="flex-end">
        <Button variant="default" onClick={() => void loadLatest()} loading={busy === 'load'}>
          Load latest
        </Button>
        <Button color="red" onClick={() => void keepMine()} loading={busy === 'keep'}>
          Overwrite with mine
        </Button>
      </Group>
    </Modal>
  );
}
