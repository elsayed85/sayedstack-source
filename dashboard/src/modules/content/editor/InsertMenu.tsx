/**
 * The block picker: ⌘I, "/" on an empty line, or the "Insert block" button. Type to filter, ↑/↓ to move,
 * Enter to insert. The block lands where the cursor was, with its first field selected; Tab moves on.
 */
import { Badge, Group, Kbd, Modal, ScrollArea, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import type { EditorView } from '@codemirror/view';
import { IconCode, IconPhoto, IconSearch } from '@tabler/icons-react';
import type { ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { useCallback, useMemo, useState, type RefObject } from 'react';
import { notifyProblem } from '@/shell';
import { useUpload } from '../media/useUpload';
import { IMAGE_TYPES } from '../media/upload';
import { catalog } from '../mdx/catalog';
import classes from './Editor.module.css';
import { insertSnippet, uploadIntoEditor } from './insert';

type Item = {
  id: string;
  label: string;
  description: string;
  group: string;
  search: string;
  run: (view: EditorView) => void;
};

export function useBodyInsert(codeRef: RefObject<ReactCodeMirrorRef | null>) {
  const [opened, setOpened] = useState(false);
  const { upload } = useUpload();
  // A callback ref kept in state: the hook's result is read during render, which a ref object can't be.
  const [fileInput, setFileInput] = useState<HTMLInputElement | null>(null);
  const pickImage = useCallback(() => fileInput?.click(), [fileInput]);

  const open = useCallback(() => setOpened(true), []);
  const close = useCallback(() => {
    setOpened(false);
    codeRef.current?.view?.focus();
  }, [codeRef]);

  const uploadFiles = useCallback(
    async (files: File[], view: EditorView) => {
      for (const file of files) {
        try {
          await uploadIntoEditor(view, file, upload);
        } catch (e) {
          notifyProblem(e, "Couldn't upload");
        }
      }
      view.focus();
    },
    [upload],
  );

  const items = useMemo<Item[]>(
    () => [
      {
        id: 'image',
        label: 'Image…',
        description: 'Upload an image and insert it as a Figure. You can also paste or drop one.',
        group: 'Media',
        search: 'image upload picture figure screenshot',
        run: () => pickImage(),
      },
      {
        id: 'code',
        label: 'Code block',
        description: 'A fenced block with a language and an optional file name.',
        group: 'Code',
        search: 'code fence snippet',
        run: (view) => insertSnippet(view, '```${1:ts} title="${2:file.ts}"\n${3}\n```'),
      },
      ...catalog.map((c) => ({
        id: c.name,
        label: c.label,
        description: c.description,
        group: c.group,
        search: [c.name, c.label, ...(c.keywords ?? [])].join(' ').toLowerCase(),
        run: (view: EditorView) => insertSnippet(view, c.snippet),
      })),
    ],
    [pickImage],
  );

  const choose = (item: Item) => {
    const view = codeRef.current?.view;
    setOpened(false);
    if (!view) return;
    view.focus();
    item.run(view);
  };

  const onFilesPicked = (files: FileList | null) => {
    const view = codeRef.current?.view;
    if (files && view) void uploadFiles([...files], view);
  };

  return { opened, open, close, items, choose, uploadFiles, pickImage, setFileInput, onFilesPicked };
}

export type BodyInsert = ReturnType<typeof useBodyInsert>;

export function InsertMenu({ insert }: { insert: BodyInsert }) {
  const { opened, items, choose, close, setFileInput, onFilesPicked } = insert;
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const q = query.trim().toLowerCase();
  const shown = q
    ? items.filter((i) =>
        q.split(/\s+/).every((w) => i.search.includes(w) || i.label.toLowerCase().includes(w)),
      )
    : items;
  const current = Math.min(active, Math.max(shown.length - 1, 0));

  const pick = (index: number) => {
    const item = shown[index];
    if (!item) return;
    setQuery('');
    setActive(0);
    choose(item);
  };

  return (
    <>
      <input
        ref={setFileInput}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        multiple
        hidden
        aria-label="Upload an image into the body"
        onChange={(e) => {
          onFilesPicked(e.currentTarget.files);
          e.currentTarget.value = '';
        }}
      />
      <Modal
        opened={opened}
        onClose={() => {
          setQuery('');
          close();
        }}
        title="Insert a block"
        returnFocus={false}
        size="lg"
        padding="sm"
      >
        <Stack gap="xs">
          <TextInput
            aria-label="Search blocks"
            placeholder="Callout, steps, chart, image…"
            leftSection={<IconSearch size={16} />}
            data-autofocus
            value={query}
            onChange={(e) => {
              setQuery(e.currentTarget.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((current + 1) % Math.max(shown.length, 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((current - 1 + shown.length) % Math.max(shown.length, 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                pick(current);
              }
            }}
          />
          <ScrollArea.Autosize mah={420} type="auto">
            <Stack gap={2} role="listbox" aria-label="Blocks">
              {shown.map((item, index) => (
                <UnstyledButton
                  key={item.id}
                  role="option"
                  aria-selected={index === current}
                  className={classes.insertItem}
                  data-active={index === current || undefined}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => pick(index)}
                >
                  <Group gap="sm" wrap="nowrap" align="flex-start">
                    {item.id === 'image' ? (
                      <IconPhoto size={18} style={{ marginTop: 2 }} />
                    ) : (
                      <IconCode size={18} style={{ marginTop: 2 }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Group gap={6}>
                        <Text size="sm" fw={500}>
                          {item.label}
                        </Text>
                        <Badge size="xs" variant="light" color="gray">
                          {item.group}
                        </Badge>
                      </Group>
                      <Text size="xs" c="dimmed">
                        {item.description}
                      </Text>
                    </div>
                  </Group>
                </UnstyledButton>
              ))}
              {shown.length === 0 && (
                <Text size="sm" c="dimmed" p="sm">
                  No block matches “{query}”.
                </Text>
              )}
            </Stack>
          </ScrollArea.Autosize>
          <Group gap="md" justify="flex-end">
            <Text size="xs" c="dimmed">
              <Kbd size="xs">↑</Kbd> <Kbd size="xs">↓</Kbd> move · <Kbd size="xs">Enter</Kbd> insert ·{' '}
              <Kbd size="xs">Tab</Kbd> next field
            </Text>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
