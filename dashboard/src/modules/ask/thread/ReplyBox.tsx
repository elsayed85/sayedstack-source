import { Button, Group, Paper, SegmentedControl, Text } from '@mantine/core';
import CodeMirror from '@uiw/react-codemirror';
import { markdown } from '@codemirror/lang-markdown';
import { EditorView } from '@codemirror/view';
import { useState } from 'react';
import { renderMarkdown } from './renderMarkdown';
import classes from './ThreadView.module.css';
const extensions = [
  markdown(),
  EditorView.lineWrapping,
  EditorView.contentAttributes.of({ 'aria-label': 'Reply text' }),
];
export function ReplyBox({
  text,
  setText,
  submit,
  label,
  busy,
  cancel,
}: {
  text: string;
  setText: (value: string) => void;
  submit: () => void;
  label: string;
  busy: boolean;
  cancel?: () => void;
}) {
  const [mode, setMode] = useState('write');
  return (
    <Paper
      withBorder
      p="sm"
      data-ask-reply
      onKeyDownCapture={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          if (text.trim() && !busy) submit();
        }
      }}
    >
      <Group justify="space-between" mb="sm">
        <Text size="sm" fw={600}>
          {label}
        </Text>
        <SegmentedControl
          size="xs"
          value={mode}
          onChange={setMode}
          data={[
            { value: 'write', label: 'Write' },
            { value: 'preview', label: 'Preview' },
          ]}
        />
      </Group>
      {mode === 'write' ? (
        <CodeMirror
          value={text}
          onChange={setText}
          extensions={extensions}
          basicSetup={{ lineNumbers: false, foldGutter: false, highlightActiveLine: false }}
          minHeight="140px"
          editable={!busy}
        />
      ) : (
        <div className={classes.markdown}>{renderMarkdown(text || 'Nothing to preview yet.')}</div>
      )}
      <Group justify="space-between" mt="sm">
        <Text size="xs" c="dimmed">
          Markdown · ⌘/Ctrl Enter to send
        </Text>
        <Group gap="xs">
          {cancel && (
            <Button variant="subtle" onClick={cancel}>
              Cancel edit
            </Button>
          )}
          <Button loading={busy} disabled={!text.trim() || text.length > 20000} onClick={submit}>
            {label}
          </Button>
        </Group>
      </Group>
    </Paper>
  );
}
