import { useState } from 'react';
export function useDraft(threadId: string) {
  const key = `ask:draft:${threadId}`;
  const [text, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) ?? '';
    } catch {
      return '';
    }
  });
  const setText = (value: string) => {
    setValue(value);
    try {
      localStorage.setItem(key, value);
    } catch {
      /* Storage may be unavailable. */
    }
  };
  const clear = () => {
    setValue('');
    try {
      localStorage.removeItem(key);
    } catch {
      /* The in-memory draft is still cleared. */
    }
  };
  return { text, setText, clear };
}
