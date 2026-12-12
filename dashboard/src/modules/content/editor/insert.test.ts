import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it, vi } from 'vitest';
import { catalogEntry } from '../mdx/catalog';
import { insertSnippet, uploadIntoEditor } from './insert';

function editor(doc = '') {
  const parent = document.createElement('div');
  document.body.append(parent);
  const view = new EditorView({
    state: EditorState.create({ doc, selection: { anchor: doc.length } }),
    parent,
  });
  const selected = () => view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);
  return { view, selected, text: () => view.state.doc.toString() };
}

const png = (name = 'diagram.png', size = 1000) =>
  new File([new Uint8Array(size)], name, { type: 'image/png' });
const media = (url: string) => ({
  id: 'm1',
  url,
  content_type: 'image/png',
  size_bytes: 1000,
  width: 800,
  height: 400,
  original_filename: 'diagram.png',
  created_at: '2026-12-06T00:00:00Z',
});

describe('insertSnippet', () => {
  it('inserts a component on its own lines and selects the first field', () => {
    const { view, selected, text } = editor('Intro');
    insertSnippet(view, catalogEntry('Callout').snippet);
    expect(text()).toMatch(/^Intro\n\n<Callout tone="note" title="Title">/);
    expect(selected()).toBe('note');
  });

  it('puts the cursor in a Figure’s alt text when the image is already known', () => {
    const { view, selected, text } = editor();
    insertSnippet(view, '<Figure src="https://media.test/a.png" alt="${1}" caption="${2}" />');
    expect(text()).toBe('<Figure src="https://media.test/a.png" alt="" caption="" />\n');
    expect(selected()).toBe('');
    expect(view.state.selection.main.from).toBe(text().indexOf('alt="') + 5);
  });
});

describe('uploadIntoEditor', () => {
  it('shows a placeholder while uploading, then a Figure with the cursor in alt', async () => {
    const { view, text } = editor('Before\n');
    let finish: (v: ReturnType<typeof media>) => void = () => undefined;
    const upload = vi.fn(() => new Promise<ReturnType<typeof media>>((r) => (finish = r)));
    const done = uploadIntoEditor(view, png(), upload);
    expect(text()).toContain('Uploading diagram.png…');
    finish(media('https://media.test/diagram.png'));
    await done;
    expect(text()).not.toContain('Uploading');
    expect(text()).toContain('<Figure src="https://media.test/diagram.png" alt="" caption="" />');
    expect(view.state.selection.main.from).toBe(text().indexOf('alt="') + 5);
  });

  it('removes the placeholder and passes the problem on when the upload fails', async () => {
    const { view, text } = editor('Before\n');
    const upload = vi.fn(() => Promise.reject(new Error('boom')));
    await expect(uploadIntoEditor(view, png(), upload)).rejects.toThrow('boom');
    expect(text()).toBe('Before\n');
  });

  it('refuses a 6 MB image without uploading it', async () => {
    const { view, text } = editor('Before\n');
    const upload = vi.fn();
    await expect(uploadIntoEditor(view, png('big.png', 6 * 1024 * 1024), upload)).rejects.toThrow(
      /Images can be up to 5 MB/,
    );
    expect(upload).not.toHaveBeenCalled();
    expect(text()).toBe('Before\n');
  });
});
