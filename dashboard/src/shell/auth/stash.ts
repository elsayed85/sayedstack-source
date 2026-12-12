/**
 * Keeps unsaved edits across the sign-in round trip. When a session ends mid-edit, open editors stash their
 * state here before the page leaves for Auth, and take it back when they mount again.
 */
const PREFIX = 'dashboard.stash.';
const handlers = new Set<() => void>();

export function stashEdits(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: nothing more we can do before leaving.
  }
}

/** Returns the stashed value once, then forgets it. */
export function takeStash<T>(key: string): T | null {
  const raw = sessionStorage.getItem(PREFIX + key);
  if (raw === null) return null;
  sessionStorage.removeItem(PREFIX + key);
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Registers a handler that runs right before the page leaves for sign-in; returns an unsubscribe. */
export function onBeforeSignIn(handler: () => void): () => void {
  handlers.add(handler);
  return () => handlers.delete(handler);
}

let leavingForSignIn = false;

/** Stashes open edits; the page is about to leave for Auth. */
export function runBeforeSignIn(): void {
  leavingForSignIn = true;
  for (const handler of handlers) handler();
}

/** True once the page is leaving for sign-in, so "unsaved changes" prompts can stand aside. */
export const isLeavingForSignIn = (): boolean => leavingForSignIn;

/** Reads without forgetting (safe in a state initialiser, which StrictMode may run twice). */
export function readStash<T>(key: string): T | null {
  const raw = sessionStorage.getItem(PREFIX + key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearStash(key: string): void {
  sessionStorage.removeItem(PREFIX + key);
}
