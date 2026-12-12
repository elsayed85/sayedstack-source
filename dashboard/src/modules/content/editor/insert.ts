/** Inserting blocks and uploaded images into the body editor. */
import { snippet } from '@codemirror/autocomplete';
import type { EditorView } from '@codemirror/view';
import { ApiProblem } from '@/shell';
import type { Media } from '../api/types';
import { uploadProblem } from '../media/upload';

/**
 * Inserts `template` (CodeMirror snippet syntax) as a block of its own: on the cursor's line when it is empty,
 * otherwise after it with a blank line between. Selects the first field.
 */
export function insertSnippet(view: EditorView, template: string): void {
  const { doc } = view.state;
  const line = doc.lineAt(view.state.selection.main.head);
  const blank = line.text.trim() === '';
  const afterText = line.number > 1 && doc.line(line.number - 1).text.trim() !== '';
  const prefix = blank ? (afterText ? '\n' : '') : '\n\n';
  const suffix = line.to === doc.length ? '\n' : '';
  snippet(prefix + template + suffix)(view, null, blank ? line.from : line.to, line.to);
}

export const figureSnippet = (url: string) =>
  `<Figure src="${url.replace(/[{}"]/g, '')}" alt="\${1}" caption="\${2}" />`;

/**
 * Uploads `file` and inserts it as a `<Figure>` where the cursor was, with the cursor in `alt`. While the upload
 * runs a placeholder line says so; on failure the placeholder goes and the problem is thrown.
 */
export async function uploadIntoEditor(
  view: EditorView,
  file: File,
  upload: (file: File) => Promise<Media>,
): Promise<void> {
  const problem = uploadProblem(file);
  if (problem)
    throw new ApiProblem({
      type: 'upload-refused',
      title: "Can't upload this file",
      status: 0,
      detail: problem,
    });

  const marker = `Uploading ${file.name}…`;
  const { from } = view.state.selection.main;
  const line = view.state.doc.lineAt(from);
  const prefix = line.text.trim() === '' ? '' : '\n';
  const at = line.text.trim() === '' ? line.from : line.to;
  view.dispatch({ changes: { from: at, insert: prefix + marker } });

  const find = () => view.state.doc.toString().indexOf(marker);
  try {
    const media = await upload(file);
    const index = find();
    const range =
      index < 0
        ? { from: view.state.selection.main.head, to: view.state.selection.main.head }
        : { from: index, to: index + marker.length };
    snippet(figureSnippet(media.url))(view, null, range.from, range.to);
  } catch (error) {
    const index = find();
    if (index >= 0) {
      const start = prefix && view.state.sliceDoc(index - 1, index) === '\n' ? index - 1 : index;
      view.dispatch({ changes: { from: start, to: index + marker.length } });
    }
    throw error;
  }
}
