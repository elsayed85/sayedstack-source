export const languages = ['en', 'de', 'ar', 'ar-gulf', 'ar-eg'] as const;
export type Language = (typeof languages)[number];
export type ContentLanguage = Exclude<Language, 'ar-gulf' | 'ar-eg'>;
export const siteLanguages = languages.filter((lang) => lang !== 'en');
export const languageOptions = ['en', 'de', 'ar'] as const;
export const siteLanguageStorageKey = 'portfolio-site-language';

export const contentLanguage = (lang: Language): ContentLanguage =>
  lang === 'ar-gulf' || lang === 'ar-eg' ? 'ar' : lang;
export const htmlLanguage = (lang: Language): ContentLanguage | 'ar-EG' =>
  lang === 'ar-eg' ? 'ar-EG' : contentLanguage(lang);

// One Gulf page serves all six GCC countries; generic Arabic is the fallback.
export const searchLanguageTags: Record<Language, readonly string[]> = {
  en: ['en'],
  de: ['de'],
  ar: ['ar'],
  'ar-gulf': ['ar-SA', 'ar-AE', 'ar-QA', 'ar-KW', 'ar-BH', 'ar-OM'],
  'ar-eg': ['ar-EG'],
};

export function localPath(lang: Language, path = '/'): string {
  const normalized = path === '/' ? '/' : path.startsWith('/') ? path : `/${path}`;
  const pagePath = normalized.endsWith('/') ? normalized : `${normalized}/`;
  return lang === 'en' ? pagePath : `/${lang}${pagePath}`;
}

export function preferredHomePath(savedLanguage: string | null): string | undefined {
  const language = languages.find((value) => value === savedLanguage);
  return language && language !== 'en' ? localPath(language) : undefined;
}

export function getLanguage(pathname: string): Language {
  const first = pathname.split('/')[1];
  return languages.find((lang) => lang !== 'en' && lang === first) ?? 'en';
}

export function localizedPath(pathname: string, lang: Language): string {
  const current = getLanguage(pathname);
  const unprefixed = current === 'en' ? pathname : pathname.slice(current.length + 1) || '/';
  return localPath(lang, unprefixed);
}

const regionalSearchPageKinds = new Set([
  'home',
  'about',
  'contact',
  'recruiter',
  'work',
  'case-study',
  'experience',
  'blog',
]);

export function searchResultPath(pathname: string, lang: Language, kind: string): string {
  if ((lang === 'ar-gulf' || lang === 'ar-eg') && regionalSearchPageKinds.has(kind)) {
    return localizedPath(pathname, lang);
  }
  return pathname;
}
