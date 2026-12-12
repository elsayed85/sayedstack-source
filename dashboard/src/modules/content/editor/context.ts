import { createContext, useContext } from 'react';
import type { PostDraft } from './usePostDraft';

export type PanelTab = 'post' | 'cover' | 'seo' | 'checks' | 'source';

export type EditorContextValue = {
  draft: PostDraft;
  tab: PanelTab;
  setTab: (tab: PanelTab) => void;
  /** Opens the panel that holds `field` (a dotted API field like `seo.title`) and focuses it. */
  focusField: (field: string) => void;
};

export const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditor(): EditorContextValue {
  const value = useContext(EditorContext);
  if (!value) throw new Error('useEditor needs the editor');
  return value;
}

export function panelFor(field: string): PanelTab | null {
  if (field === 'title' || field === 'description' || field === 'body_mdx') return null;
  if (field.startsWith('seo')) return 'seo';
  if (field.startsWith('cover')) return 'cover';
  return 'post';
}
