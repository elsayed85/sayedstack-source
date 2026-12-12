import type { components } from './schema';

type S = components['schemas'];
export type AdminPost = S['AdminPostOut'];
export type PostSummary = S['AdminPostSummaryOut'];
export type PostIn = S['PostIn'];
export type PostReplaceIn = S['PostReplaceIn'];
export type PreviewIn = S['PreviewIn'];
export type PreviewOut = S['PreviewOut'];
export type Term = S['TermOut'];
export type TermIn = S['TermIn'];
export type Media = S['MediaOut'];
export type Kind = S['Kind'];
export type Lang = S['Lang'];
export type Status = S['Status'];
export type Check = S['CheckOut'];
export type TermKind = 'topics' | 'series';

export const KINDS: Kind[] = ['article', 'note', 'snippet', 'talk', 'link'];
export const LANGS: Lang[] = ['en', 'de', 'ar'];

export const KIND_LABEL: Record<Kind, string> = {
  article: 'Article',
  note: 'Note',
  snippet: 'Snippet',
  talk: 'Talk',
  link: 'Link',
};

export const KIND_HINT: Record<Kind, string> = {
  article: 'A long read with a cover',
  note: 'Short, TIL-style',
  snippet: 'Code first',
  talk: 'An event, with slides and video',
  link: 'An external URL with commentary',
};

export const LANG_LABEL: Record<Lang, string> = { en: 'English', de: 'German', ar: 'Arabic' };

/** A term's name in English (always present), for lists and pickers. */
export const termName = (t: Term) => t.translations.en?.name ?? t.slug;
