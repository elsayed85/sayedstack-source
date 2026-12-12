// Draft previews (ADR 0018). The dashboard frames this page and posts a message after each change it saves.
// The page reloads itself so every block (charts, diagrams, code tabs) starts as it does on the live site.
// Only the parent window counts, and only the dashboard may frame /preview/ (server/server.mjs).
const scrollKey = `preview-scroll:${window.location.pathname}`;

function remembered(): number | null {
  try {
    const value = window.sessionStorage.getItem(scrollKey);
    window.sessionStorage.removeItem(scrollKey);
    return value === null ? null : Number(value);
  } catch {
    return null;
  }
}

const y = remembered();
if (y !== null && Number.isFinite(y)) {
  // Browsers restore scroll on reload too, but images and diagrams that load late can move it.
  window.addEventListener('load', () => window.scrollTo(0, y), { once: true });
}

window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.source === window) return;
  if ((event.data as { type?: unknown } | null)?.type !== 'sayedstack:preview-refresh') return;
  try {
    window.sessionStorage.setItem(scrollKey, String(window.scrollY));
  } catch {
    // Storage blocked: the browser's own scroll restoration still applies.
  }
  window.location.reload();
});

// Every page but /preview/ refuses to be framed, so a link followed inside the frame would leave it blank.
// Links to other pages open in a new tab; links within the page (the table of contents) stay here.
document.addEventListener(
  'click',
  (event) => {
    const link = (event.target as Element | null)?.closest?.('a[href]');
    if (!(link instanceof HTMLAnchorElement) || link.getAttribute('href')?.startsWith('#')) return;
    link.target = '_blank';
    link.rel = 'noopener';
  },
  { capture: true },
);

export {};
