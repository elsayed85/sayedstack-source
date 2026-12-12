import { modals } from '@mantine/modals';
import { useEffect, useRef } from 'react';
import { isLeavingForSignIn } from '../auth/stash';
import { useBlocker } from 'react-router';

/**
 * Guards leaving a page (in the app or the tab) while `dirty`. With `flush`, in-app navigation first tries to
 * save (e.g. a draft that autosaves anyway) and only asks when that fails. A navigation whose state has
 * `unguarded: true` (the page moving itself, e.g. after creating or deleting) always goes through.
 */
export function useUnsavedGuard(
  dirty: boolean,
  options: { message?: string; flush?: () => Promise<boolean> } = {},
): void {
  const { message = 'Your latest changes are not saved yet.', flush } = options;
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      currentLocation.pathname !== nextLocation.pathname &&
      (nextLocation.state as { unguarded?: boolean } | null)?.unguarded !== true,
  );

  // The latest blocker and flush, read when a navigation is blocked. Keeping them out of the effect's deps
  // matters: a flush re-renders the page (saving…, saved), and restarting on every render would save forever.
  const latest = useRef({ blocker, flush });
  useEffect(() => {
    latest.current = { blocker, flush };
  });

  const blocked = blocker.state === 'blocked' ? blocker.location : null;
  useEffect(() => {
    if (!blocked) return;
    let cancelled = false;
    const ask = () =>
      modals.openConfirmModal({
        title: 'Leave without saving?',
        children: message,
        labels: { confirm: 'Leave', cancel: 'Stay' },
        confirmProps: { color: 'red' },
        onConfirm: () => latest.current.blocker.proceed?.(),
        onCancel: () => latest.current.blocker.reset?.(),
      });
    const save = latest.current.flush;
    if (save) {
      void save().then((saved) => {
        if (cancelled) return;
        if (saved) latest.current.blocker.proceed?.();
        else ask();
      });
    } else ask();
    return () => {
      cancelled = true;
    };
  }, [blocked, message]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      // Leaving for sign-in: the edits are stashed and come back afterwards, so don't ask.
      if (!isLeavingForSignIn()) event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);
}
