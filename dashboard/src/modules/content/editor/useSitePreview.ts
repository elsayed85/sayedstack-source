/**
 * The site's own rendering of the draft (ADR 0018). Content keeps what is being written under an unguessable
 * id; the site renders it at `/preview/{id}`. The first call creates the preview, each change after a short
 * pause replaces it, and `revision` counts the replacements so the frame knows when to reload. A preview that
 * expired (two hours without changes) is created again. Any other failure is reported, and the editor falls
 * back to the quick preview until "Try again" or the next change.
 */
import { useDebouncedValue } from '@mantine/hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiProblem, useShell } from '@/shell';
import { usePreviewApi } from '../api/hooks';
import type { PostIn, PreviewIn } from '../api/types';

export const SITE_PREVIEW_DEBOUNCE_MS = 400;
/** Content keeps a preview two hours after its last write; renew a little before that. */
const PREVIEW_LIFETIME_MS = 2 * 3600_000 - 60_000;

export type SitePreviewState = {
  /** The page to frame, once the preview exists. */
  url: string | null;
  /** How many times the draft was sent again since the preview was created. */
  revision: number;
  updating: boolean;
  error: unknown;
  retry: () => void;
};

export function useSitePreview({
  enabled,
  postId,
  post,
}: {
  enabled: boolean;
  postId: string | null;
  post: PostIn;
}): SitePreviewState {
  const { config } = useShell();
  const api = usePreviewApi();
  const print = JSON.stringify({ post_id: postId, post } satisfies PreviewIn);
  const [debounced] = useDebouncedValue(print, SITE_PREVIEW_DEBOUNCE_MS);
  const [state, setState] = useState({
    id: null as string | null,
    revision: 0,
    updating: false,
    error: null as unknown,
  });
  const [attempt, setAttempt] = useState(0);
  const sent = useRef<string | null>(null);
  const id = useRef<string | null>(null);
  const sentAt = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (!enabled) return;
    // Unchanged and still alive: nothing to send. A preview left alone for two hours (say, while in Write
    // or Quick) has expired, so it is sent again, which re-creates it.
    const expired = Date.now() - sentAt.current > PREVIEW_LIFETIME_MS;
    if (sent.current === debounced && !expired) return;
    sent.current = debounced;
    sentAt.current = Date.now();
    const body = JSON.parse(debounced) as PreviewIn;
    chain.current = chain.current.then(async () => {
      setState((s) => ({ ...s, updating: true }));
      try {
        let current = id.current;
        if (current) {
          try {
            await api.replace(current, body);
          } catch (error) {
            if (!(error instanceof ApiProblem && error.slug === 'preview-not-found')) throw error;
            current = null;
          }
        }
        const created = current === null;
        if (created) current = (await api.create(body)).id;
        id.current = current;
        setState((s) => ({
          id: current,
          revision: created ? s.revision : s.revision + 1,
          updating: false,
          error: null,
        }));
      } catch (error) {
        sent.current = null;
        setState((s) => ({ ...s, updating: false, error }));
      }
    });
  }, [enabled, debounced, attempt, api]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    url: state.id ? `${config.siteUrl}/preview/${state.id}` : null,
    revision: state.revision,
    updating: state.updating,
    error: state.error,
    retry,
  };
}
