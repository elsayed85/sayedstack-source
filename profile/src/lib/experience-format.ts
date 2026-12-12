import { contentLanguage, type Language } from '../i18n/routing.ts';

/** A month written as `YYYY-MM`. */
export type YearMonth = `${number}-${number}`;

function parse(value: string): { year: number; month: number } {
  const [year, month] = value.split('-').map(Number);
  return { year, month };
}

/** Months in a role, counting the first and last month (LinkedIn's convention). */
export function monthsBetween(start: string, end?: string, now: Date = new Date()): number {
  const from = parse(start);
  const to = end ? parse(end) : { year: now.getFullYear(), month: now.getMonth() + 1 };
  return (to.year - from.year) * 12 + (to.month - from.month) + 1;
}

export function formatDuration(months: number, lang: Language): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const language = contentLanguage(lang);

  if (language === 'de') {
    return [years && `${years} J.`, rest && `${rest} Mon.`].filter(Boolean).join(' ');
  }

  if (language === 'ar') {
    const yearText = years === 1 ? 'سنة' : years === 2 ? 'سنتان' : years ? `${years} سنوات` : '';
    const monthText = rest === 1 ? 'شهر' : rest === 2 ? 'شهران' : rest ? `${rest} أشهر` : '';
    return [yearText, monthText].filter(Boolean).join(' و');
  }

  return [
    years && `${years} ${years === 1 ? 'yr' : 'yrs'}`,
    rest && `${rest} ${rest === 1 ? 'mo' : 'mos'}`,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * A duration rounded to the nearest year, for short summaries such as the home page
 * ("1 yr 7 mos" becomes "~2 yrs"). Under six months, and on whole years, it stays exact.
 * Pages that list roles in detail keep the exact LinkedIn-style duration.
 */
export function formatApproxDuration(months: number, lang: Language): string {
  if (months < 6 || months % 12 === 0) return formatDuration(months, lang);
  const years = Math.max(1, Math.round(months / 12));
  const language = contentLanguage(lang);

  if (language === 'de') return `ca. ${formatDuration(years * 12, lang)}`;

  if (language === 'ar') {
    const dialect = lang !== 'ar';
    const prefix = dialect ? 'حوالي' : 'نحو';
    const unit =
      years === 1 ? 'سنة' : years === 2 ? 'سنتين' : `${years} ${dialect ? 'سنين' : 'سنوات'}`;
    return `${prefix} ${unit}`;
  }

  return `~${formatDuration(years * 12, lang)}`;
}

const presentLabel = { en: 'Present', de: 'heute', ar: 'الآن' } as const;

function formatMonth(value: string, lang: Language): string {
  const { year, month } = parse(value);
  const language = contentLanguage(lang);
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG-u-nu-latn' : language, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function formatPeriod(start: string, end: string | undefined, lang: Language): string {
  const to = end ? formatMonth(end, lang) : presentLabel[contentLanguage(lang)];
  return `${formatMonth(start, lang)} – ${to}`;
}

/** Whole years since a `YYYY-MM` start, for "{years}+ years" copy. */
export function yearsSince(start: string, now: Date = new Date()): number {
  return Math.floor(monthsBetween(start, undefined, now) / 12);
}

/** The earliest start and latest end across roles; `end` is undefined while any role is current. */
export function spanOf(roles: readonly { start: string; end?: string }[]): {
  start: string;
  end?: string;
} {
  const start = roles.map((role) => role.start).sort()[0];
  if (roles.some((role) => !role.end)) return { start };
  const end = roles
    .map((role) => role.end as string)
    .sort()
    .at(-1);
  return { start, end };
}
