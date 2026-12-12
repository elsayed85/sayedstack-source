export function readReturnKey(fragment: string): string | null {
  const key = fragment.replace(/^#/, '');
  return /^ask_rk_[A-Za-z0-9_-]{43}$/.test(key) ? key : null;
}
export function returnLink(origin: string, key: string): string {
  if (!readReturnKey(key)) throw new Error('Ask did not return a valid thread link.');
  return new URL(`/t#${key}`, origin).href;
}
