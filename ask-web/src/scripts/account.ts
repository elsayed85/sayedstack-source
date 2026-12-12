import { session } from '../lib/auth';
import { publicConfig } from '../lib/config';
const root = document.querySelector('[data-account-page]');
if (root) {
  const status = root.querySelector<HTMLElement>('[data-account-status]')!;
  const actions = root.querySelector<HTMLElement>('[data-account-actions]')!;
  let busy = false;
  const request = async (path: string, method = 'GET') => {
    const token = await session().token();
    if (!token) throw new Error('Please sign in to continue.');
    const response = await fetch(`${publicConfig.authIssuer}${path}`, {
      method,
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error('The account request could not finish. Please try again.');
    return response;
  };
  void session()
    .start()
    .then(() => {
      actions.hidden = !session().signedIn();
      status.textContent = session().signedIn() ? '' : 'Sign in to manage your account.';
    })
    .catch(() => {
      status.textContent = 'Sign-in is temporarily unavailable.';
    });
  root.querySelector('[data-export]')?.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    try {
      const response = await request('/v1/me/export');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sayedstack-account.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = 'Your data download is ready.';
    } catch (e) {
      status.textContent = (e as Error).message;
    } finally {
      busy = false;
    }
  });
  root.querySelector('[data-sign-out]')?.addEventListener('click', async () => {
    try {
      await session().signOut();
      location.replace('/');
    } catch (e) {
      status.textContent = (e as Error).message;
    }
  });
  root.querySelector('[data-delete-account]')?.addEventListener('click', async () => {
    if (
      busy ||
      !confirm(
        'Permanently delete your SayedStack account, questions, conversations, and likes? This cannot be undone.',
      )
    )
      return;
    busy = true;
    try {
      await request('/v1/me', 'DELETE');
      session().dispose();
      location.replace('/');
    } catch (e) {
      status.textContent = (e as Error).message;
      busy = false;
    }
  });
}
