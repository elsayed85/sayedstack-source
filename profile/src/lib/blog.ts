import { contentLanguage, type Language } from '../i18n';

export function formatDate(date: Date, lang: Language = 'en'): string {
  return new Intl.DateTimeFormat(contentLanguage(lang), {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** An event date (`YYYY-MM-DD`) in the reader's language. */
export function formatDay(day: string, lang: Language = 'en'): string {
  return formatDate(new Date(`${day}T00:00:00Z`), lang);
}

export function formatNumber(value: number, lang: Language = 'en'): string {
  return new Intl.NumberFormat(contentLanguage(lang)).format(value);
}
