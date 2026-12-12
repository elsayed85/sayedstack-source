import { LANGS, type Lang, type Term, type TermIn } from '../api/types';

export type TermForm = { slug: string; translations: Record<Lang, { name: string; description: string }> };

const blank = () => ({ name: '', description: '' });

export function emptyTermForm(): TermForm {
  return { slug: '', translations: { en: blank(), de: blank(), ar: blank() } };
}

export function fromTerm(term: Term): TermForm {
  const form = emptyTermForm();
  for (const lang of LANGS) {
    const t = term.translations[lang];
    if (t) form.translations[lang] = { name: t.name, description: t.description ?? '' };
  }
  return { ...form, slug: term.slug };
}

/** Only languages with a name are sent; English is required. */
export function toTermIn(form: TermForm): TermIn {
  const translations: TermIn['translations'] = {};
  for (const lang of LANGS) {
    const t = form.translations[lang];
    if (t.name.trim()) translations[lang] = { name: t.name.trim(), description: t.description.trim() };
  }
  return { slug: form.slug, translations };
}

export const filled = (form: TermForm, lang: Lang) => form.translations[lang].name.trim() !== '';
