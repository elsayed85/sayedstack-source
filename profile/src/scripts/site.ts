import {
  arabicVariantStorageKey,
  preferredArabicVariant,
  type ArabicVariant,
} from '../lib/arabic-region';
import { getLanguage, preferredHomePath, siteLanguageStorageKey } from '../i18n/routing';

function savedPreference(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

const rememberedHome = preferredHomePath(savedPreference(siteLanguageStorageKey));
if (window.location.pathname === '/' && rememberedHome) {
  window.location.replace(`${rememberedHome}${window.location.search}${window.location.hash}`);
}

const preferredVariant = preferredArabicVariant(
  navigator.languages?.[0] ?? navigator.language,
  Intl.DateTimeFormat().resolvedOptions().timeZone,
  savedPreference(arabicVariantStorageKey),
);
// Keep every URL stable for visitors and crawlers. A person's region only
// chooses the destination when they explicitly click the Arabic language link.
document.querySelectorAll<HTMLAnchorElement>('[data-arabic-primary]').forEach((link) => {
  const path =
    preferredVariant === 'gulf'
      ? link.dataset.gulfPath
      : preferredVariant === 'egyptian'
        ? link.dataset.egyptianPath
        : link.dataset.standardPath;
  if (path) link.href = path;
});

document.querySelectorAll<HTMLAnchorElement>('[data-arabic-variant]').forEach((link) => {
  link.addEventListener('click', () => {
    try {
      window.localStorage.setItem(
        arabicVariantStorageKey,
        link.dataset.arabicVariant as ArabicVariant,
      );
    } catch {
      // The link still navigates, but automatic detection may apply again.
    }
  });
});

document.querySelectorAll<HTMLAnchorElement>('[data-site-language]').forEach((link) => {
  link.addEventListener('click', () => {
    try {
      const destination = new URL(link.href);
      if (destination.origin !== window.location.origin) return;
      window.localStorage.setItem(siteLanguageStorageKey, getLanguage(destination.pathname));
    } catch {
      // Navigation still works when storage is disabled.
    }
  });
});

const arabicMenus = [...document.querySelectorAll<HTMLDetailsElement>('[data-arabic-variants]')];
const preferencesMenus = [
  ...document.querySelectorAll<HTMLDetailsElement>('[data-site-preferences]'),
];
document.addEventListener('click', (event) => {
  arabicMenus.forEach((menu) => {
    if (menu.open && !menu.contains(event.target as Node)) menu.open = false;
  });
  preferencesMenus.forEach((menu) => {
    if (menu.open && !menu.contains(event.target as Node)) menu.open = false;
  });
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  arabicMenus.forEach((menu) => {
    if (!menu.open) return;
    menu.open = false;
    menu.querySelector('summary')?.focus();
  });
  preferencesMenus.forEach((menu) => {
    if (!menu.open) return;
    menu.open = false;
    menu.querySelector('summary')?.focus();
  });
});

const menuToggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
const mobileMenu = document.querySelector<HTMLElement>('[data-mobile-menu]');

function closeMenu() {
  if (!menuToggle || !mobileMenu) return;
  menuToggle.setAttribute('aria-expanded', 'false');
  menuToggle.setAttribute('aria-label', menuToggle.dataset.openLabel ?? 'Open menu');
  mobileMenu.hidden = true;
  document.body.classList.remove('menu-open');
}

if (menuToggle && mobileMenu) {
  menuToggle.addEventListener('click', () => {
    const opening = menuToggle.getAttribute('aria-expanded') !== 'true';
    menuToggle.setAttribute('aria-expanded', String(opening));
    menuToggle.setAttribute(
      'aria-label',
      opening
        ? (menuToggle.dataset.closeLabel ?? 'Close menu')
        : (menuToggle.dataset.openLabel ?? 'Open menu'),
    );
    mobileMenu.hidden = !opening;
    document.body.classList.toggle('menu-open', opening);
    if (opening) mobileMenu.querySelector<HTMLAnchorElement>('a')?.focus();
  });
  mobileMenu.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('a')) closeMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {
      closeMenu();
      menuToggle.focus();
    }
  });
}

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!prefersReducedMotion && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('can-animate');
  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -24px 0px' },
  );
  document
    .querySelectorAll<HTMLElement>('[data-reveal]')
    .forEach((element) => revealObserver.observe(element));

  const tagline = document.querySelector<HTMLElement>('[data-tagline]');
  if (tagline) {
    const taglineObserver = new IntersectionObserver(
      ([entry], observer) => {
        if (!entry.isIntersecting) return;
        tagline.querySelectorAll<HTMLElement>('.tagline-word').forEach((word, index) => {
          word.style.setProperty('--word-delay', `${Math.min(index * 90, 700)}ms`);
          word.classList.add('is-active');
        });
        observer.disconnect();
      },
      { threshold: 0.4 },
    );
    taglineObserver.observe(tagline);
  }
}

const search = document.querySelector<HTMLInputElement>('[data-blog-search]');
if (search) {
  const items = [...document.querySelectorAll<HTMLElement>('[data-blog-item]')];
  const count = document.querySelector<HTMLElement>('[data-blog-count]');
  const noResults = document.querySelector<HTMLElement>('[data-blog-no-results]');

  function updateBlog() {
    const query = search!.value.trim().toLowerCase();
    let visible = 0;
    items.forEach((item) => {
      const terms = `${item.dataset.title} ${item.dataset.description} ${item.dataset.tags}`;
      item.hidden = Boolean(query) && !terms.includes(query);
      if (!item.hidden) visible += 1;
    });
    if (count) {
      const forms = JSON.parse(count.dataset.pluralForms ?? '{}') as Record<string, string>;
      const locale = count.dataset.locale ?? 'en';
      const category = new Intl.PluralRules(locale).select(visible);
      const form =
        (visible === 0 ? forms.zero : undefined) ?? forms[category] ?? forms.other ?? '#';
      count.textContent = form.replace('#', new Intl.NumberFormat(locale).format(visible));
    }
    if (noResults) noResults.hidden = visible > 0;
  }

  search.addEventListener('input', updateBlog);
  document.querySelector<HTMLButtonElement>('[data-blog-reset]')?.addEventListener('click', () => {
    search.value = '';
    updateBlog();
    search.focus();
  });
}
