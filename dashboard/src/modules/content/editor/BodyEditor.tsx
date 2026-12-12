/** The MDX source editor: CodeMirror with Markdown highlighting, line wrapping and the insert menu. */
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { useComputedColorScheme } from '@mantine/core';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { forwardRef, useMemo } from 'react';
import classes from './Editor.module.css';

type Props = {
  value: string;
  onChange: (value: string) => void;
  onOpenInsert: () => void;
  onFiles: (files: File[], view: EditorView) => Promise<void> | void;
};

export const BodyEditor = forwardRef<ReactCodeMirrorRef, Props>(function BodyEditor(
  { value, onChange, onOpenInsert, onFiles },
  ref,
) {
  const scheme = useComputedColorScheme('light');
  const extensions = useMemo(
    () => [
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': 'Body', 'data-field': 'body_mdx' }),
      placeholder('Write in Markdown. Type / at the start of a line to insert a block.'),
      keymap.of([
        { key: 'Mod-i', run: () => (onOpenInsert(), true) },
        {
          key: '/',
          run: (view) => {
            const { from, empty } = view.state.selection.main;
            const line = view.state.doc.lineAt(from);
            if (!empty || line.text.trim() !== '') return false;
            onOpenInsert();
            return true;
          },
        },
      ]),
      EditorView.domEventHandlers({
        paste: (event, view) => {
          const files = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
          if (!files.length) return false;
          event.preventDefault();
          onFiles(files, view);
          return true;
        },
        drop: (event, view) => {
          const files = [...(event.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'));
          if (!files.length) return false;
          event.preventDefault();
          const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
          if (pos !== null) view.dispatch({ selection: { anchor: pos } });
          onFiles(files, view);
          return true;
        },
      }),
    ],
    [onOpenInsert, onFiles],
  );

  return (
    <CodeMirror
      ref={ref}
      className={classes.code}
      value={value}
      onChange={onChange}
      extensions={extensions}
      theme={scheme === 'dark' ? 'dark' : 'light'}
      basicSetup={{
        lineNumbers: false,
        foldGutter: false,
        highlightActiveLine: false,
        autocompletion: false,
        searchKeymap: true,
      }}
      minHeight="420px"
    />
  );
});
