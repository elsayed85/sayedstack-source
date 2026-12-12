const gulfRegions = new Set(['SA', 'AE', 'QA', 'KW', 'BH', 'OM']);
export const arabicVariantStorageKey = 'portfolio-arabic-variant';
export type ArabicVariant = 'standard' | 'gulf' | 'egyptian';
const gulfTimeZones = new Set([
  'Asia/Riyadh',
  'Asia/Dubai',
  'Asia/Qatar',
  'Asia/Kuwait',
  'Asia/Bahrain',
  'Asia/Muscat',
]);

// Only site interface pages have regional variants. Articles keep their single Arabic URL.
const regionalPagePaths = new Set(['/', '/experience', '/blog', '/contact']);

export function prefersGulfArabic(locale: string, timeZone: string): boolean {
  if (gulfTimeZones.has(timeZone)) return true;
  try {
    return gulfRegions.has(new Intl.Locale(locale).region ?? '');
  } catch {
    return false;
  }
}

export function prefersEgyptianArabic(locale: string, timeZone: string): boolean {
  if (timeZone === 'Africa/Cairo') return true;
  try {
    return new Intl.Locale(locale).region === 'EG';
  } catch {
    return false;
  }
}

export function preferredArabicVariant(
  locale: string,
  timeZone: string,
  saved: string | null,
): ArabicVariant {
  if (saved === 'standard' || saved === 'gulf' || saved === 'egyptian') return saved;
  if (prefersEgyptianArabic(locale, timeZone)) return 'egyptian';
  return prefersGulfArabic(locale, timeZone) ? 'gulf' : 'standard';
}

export function arabicVariantPagePath(
  pathname: string,
  variant: Exclude<ArabicVariant, 'standard'>,
): string | undefined {
  if (pathname !== '/ar' && !pathname.startsWith('/ar/')) return undefined;
  const relativePath = pathname.slice('/ar'.length) || '/';
  const normalized = relativePath.replace(/\/+$/, '') || '/';
  if (!regionalPagePaths.has(normalized)) return undefined;
  const prefix = variant === 'gulf' ? '/ar-gulf' : '/ar-eg';
  return `${prefix}${normalized === '/' ? '/' : normalized + (relativePath.endsWith('/') ? '/' : '')}`;
}

export const gulfPagePath = (pathname: string) => arabicVariantPagePath(pathname, 'gulf');
export const egyptianPagePath = (pathname: string) => arabicVariantPagePath(pathname, 'egyptian');
