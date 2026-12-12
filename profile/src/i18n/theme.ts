import type { Language } from './routing';

export const themeStorageKey = 'portfolio-color-theme';

const en = {
  preferences: 'Language and appearance',
  appearance: 'Appearance',
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};
type ThemeCopy = typeof en;

export const themeCopy: Record<Language, ThemeCopy> = {
  en,
  de: {
    preferences: 'Sprache und Darstellung',
    appearance: 'Darstellung',
    system: 'System',
    light: 'Hell',
    dark: 'Dunkel',
  },
  ar: {
    preferences: 'اللغة والمظهر',
    appearance: 'المظهر',
    system: 'حسب الجهاز',
    light: 'فاتح',
    dark: 'داكن',
  },
  'ar-gulf': {
    preferences: 'اللغة والمظهر',
    appearance: 'المظهر',
    system: 'حسب الجهاز',
    light: 'فاتح',
    dark: 'داكن',
  },
  'ar-eg': {
    preferences: 'اللغة والشكل',
    appearance: 'الشكل',
    system: 'حسب الجهاز',
    light: 'فاتح',
    dark: 'غامق',
  },
};
