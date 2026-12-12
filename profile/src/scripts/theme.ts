import { themeStorageKey } from '../i18n/theme';

type ThemeChoice = 'system' | 'light' | 'dark';

const media = window.matchMedia('(prefers-color-scheme: dark)');
const root = document.documentElement;
const colorMeta = document.querySelector<HTMLMetaElement>('[data-theme-color]');
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-theme-choice]')];

function applyTheme(choice: ThemeChoice) {
  const resolved = choice === 'system' ? (media.matches ? 'dark' : 'light') : choice;
  root.dataset.themePreference = choice;
  root.dataset.theme = resolved;
  if (colorMeta) colorMeta.content = getComputedStyle(root).getPropertyValue('--paper').trim();
  buttons.forEach((button) =>
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === choice)),
  );
}

const initial = root.dataset.themePreference;
applyTheme(initial === 'system' || initial === 'dark' ? initial : 'light');

buttons.forEach((button) => {
  button.addEventListener('click', () => {
    const choice = button.dataset.themeChoice as ThemeChoice;
    if (choice !== 'light' && choice !== 'dark' && choice !== 'system') return;
    try {
      localStorage.setItem(themeStorageKey, choice);
    } catch {
      // The choice still applies for this visit when storage is unavailable.
    }
    applyTheme(choice);
  });
});

media.addEventListener('change', () => {
  if (root.dataset.themePreference === 'system') applyTheme('system');
});
