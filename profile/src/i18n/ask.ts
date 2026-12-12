import type { Language } from './routing';

/** The link to Ask (ask.sayedstack.com, ADR 0010), shown only when PUBLIC_ASK_URL is set. */
const en = 'Ask Sayed';
const de = 'Frag Sayed';
const ar = 'اسأل سيد';

export const askLabel: Record<Language, string> = { en, de, ar, 'ar-gulf': ar, 'ar-eg': ar };
export const workLabel: Record<Language, string> = {
  en: 'Work with me',
  de: 'Zusammenarbeiten',
  ar: 'لنعمل معًا',
  'ar-gulf': 'لنعمل معًا',
  'ar-eg': 'لنعمل معًا',
};

/** Ask's address, or undefined until Ask is live. Only http(s) URLs are accepted. */
export function askUrl(value = import.meta.env.PUBLIC_ASK_URL): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const url = new URL(trimmed);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('PUBLIC_ASK_URL must be an http(s) URL.');
  }
  return url.toString();
}

export function askEntryUrl(mode: 'public' | 'private' | 'work' | 'answers' = 'public') {
  const base = askUrl();
  if (!base) return undefined;
  const path =
    mode === 'work'
      ? '/work#question'
      : mode === 'private'
        ? '/?mode=private#question'
        : mode === 'answers'
          ? '/#answers'
          : '/#question';
  return new URL(path, base).href;
}
