import { session } from '../lib/auth';
import { browserApi } from '../lib/ask/browser';
import { unwrap } from '../lib/ask/client';
export function notify(message: string) {
  const node = document.querySelector<HTMLElement>('[data-toast]');
  if (!node) return;
  node.textContent = message;
  node.hidden = false;
  setTimeout(() => {
    node.hidden = true;
  }, 6000);
}
export async function copyLink(value: string, input?: HTMLInputElement) {
  try {
    await navigator.clipboard.writeText(value);
    notify('Link copied. Keep it somewhere safe.');
  } catch {
    if (input) {
      input.focus();
      input.select();
      notify('Copy the selected link to save it.');
    } else notify('Copy the link from your browser’s address bar.');
  }
}
const theme = document.querySelector<HTMLButtonElement>('[data-theme-toggle]');
theme?.addEventListener('click', () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  theme.setAttribute(
    'aria-label',
    root.dataset.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
  );
  try {
    localStorage.setItem('sayedstack-theme', root.dataset.theme);
  } catch {}
});
const dialog = document.querySelector<HTMLDialogElement>('[data-sign-in-dialog]');
export const openSignIn = () => dialog?.showModal();
document
  .querySelectorAll('[data-sign-in]')
  .forEach((button) => button.addEventListener('click', openSignIn));
document.querySelector('[data-close-dialog]')?.addEventListener('click', () => dialog?.close());
document
  .querySelector<HTMLButtonElement>('[data-github-sign-in]')
  ?.addEventListener('click', async (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      document.dispatchEvent(new Event('ask:before-sign-in'));
      await session().signIn();
    } catch {
      document.querySelector('[data-auth-note]')!.textContent =
        'Sign-in could not start. Please try again.';
      button.disabled = false;
    }
  });
const like = document.querySelector<HTMLButtonElement>('[data-like]');
function paintLike(liked: boolean, count: number) {
  if (!like) return;
  like.setAttribute('aria-pressed', String(liked));
  like.querySelector('span')!.textContent = `${liked ? 'Liked' : 'Like answer'} · ${count}`;
  like.dataset.count = String(count);
}
async function syncSession() {
  const signedIn = session().signedIn();
  document.querySelectorAll<HTMLElement>('[data-sign-in]').forEach((el) => (el.hidden = signedIn));
  document
    .querySelectorAll<HTMLElement>('[data-account-link]')
    .forEach((el) => (el.hidden = !signedIn));
  document.dispatchEvent(new Event('ask:session'));
  if (signedIn) {
    try {
      const alert = await unwrap(browserApi.GET('/ask/v1/me/alerts'));
      const dot = document.querySelector<HTMLElement>('[data-alert-dot]');
      if (dot) dot.hidden = !alert.unseen;
    } catch {}
    if (like)
      try {
        const likes = await unwrap(
          browserApi.GET('/ask/v1/me/likes', {
            params: { query: { question_id: [like.dataset.like!] } },
          }),
        );
        paintLike(likes.liked.includes(like.dataset.like!), Number(like.dataset.count));
      } catch {}
  }
}
session().subscribe(() => void syncSession());
document.addEventListener('ask:refresh-alerts', () => void syncSession());
void session()
  .start()
  .then(syncSession)
  .catch(() => {
    document.dispatchEvent(new Event('ask:session'));
  });
like?.addEventListener('click', async () => {
  if (!session().signedIn()) {
    openSignIn();
    return;
  }
  const wasLiked = like.getAttribute('aria-pressed') === 'true';
  const oldCount = Number(like.dataset.count);
  like.disabled = true;
  paintLike(!wasLiked, Math.max(0, oldCount + (wasLiked ? -1 : 1)));
  try {
    const params = { path: { thread_id: like.dataset.like! } };
    const result = await unwrap(
      wasLiked
        ? browserApi.DELETE('/ask/v1/questions/{thread_id}/like', { params })
        : browserApi.PUT('/ask/v1/questions/{thread_id}/like', { params }),
    );
    paintLike(!wasLiked, result.like_count);
  } catch {
    paintLike(wasLiked, oldCount);
    notify('The like could not be saved. Please try again.');
  } finally {
    like.disabled = false;
  }
});
document
  .querySelector('[data-share]')
  ?.addEventListener('click', () => void copyLink(location.origin + location.pathname));
document
  .querySelector<HTMLSelectElement>('[data-sort]')
  ?.addEventListener('change', (event) =>
    (event.currentTarget as HTMLSelectElement).form?.requestSubmit(),
  );
window.addEventListener('pageshow', (event) => {
  if (event.persisted) void syncSession();
});
