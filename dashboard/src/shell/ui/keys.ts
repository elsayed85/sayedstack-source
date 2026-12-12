const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Shows `mod+s` as ⌘S on a Mac and Ctrl+S elsewhere. */
export function keyLabel(keys: string): string {
  return keys
    .split('+')
    .map((k) => {
      const key = k.trim().toLowerCase();
      if (key === 'mod') return isMac ? '⌘' : 'Ctrl';
      if (key === 'shift') return isMac ? '⇧' : 'Shift';
      if (key === 'alt') return isMac ? '⌥' : 'Alt';
      if (key === 'enter') return '↵';
      if (key === 'arrowup') return '↑';
      if (key === 'arrowdown') return '↓';
      return key.length === 1 ? key.toUpperCase() : key[0]?.toUpperCase() + key.slice(1);
    })
    .join(isMac ? '' : '+');
}

/** True when a key event happens while typing, so single-letter shortcuts must not fire. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
    !!target.closest('.cm-editor')
  );
}
