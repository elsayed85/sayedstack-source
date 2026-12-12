/**
 * The signed-in session: the access token lives only in this object's memory (design §6.3). Refreshes are
 * deduplicated in the tab and serialised across tabs with the Web Locks API; Auth's 30-second grace window
 * covers whatever still races.
 */
import type { Config } from '../config';
import { beginSignIn, logout, refreshGrant, type TokenSet } from './oauth';
import { runBeforeSignIn } from './stash';

export type SessionStatus = 'unknown' | 'signed-in' | 'signed-out' | 'expired';
const LOCK = 'sayedstack-dashboard-auth-refresh';
const SIGNED_OUT_KEY = 'dashboard.signedOut';
/** Refresh this long before expiry, and treat a token this close to expiry as gone. */
const REFRESH_AHEAD_MS = 60_000;
const USABLE_MARGIN_MS = 15_000;

type Deps = {
  fetch?: typeof fetch;
  locks?: LockManager | undefined;
  navigate?: (url: string) => void;
  now?: () => number;
};

export type Session = ReturnType<typeof createSession>;

export function createSession(cfg: Config, scopes: string[], deps: Deps = {}) {
  const fetcher = deps.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const locks = 'locks' in deps ? deps.locks : globalThis.navigator?.locks;
  const navigate = deps.navigate ?? ((url: string) => window.location.assign(url));
  const now = deps.now ?? (() => Date.now());
  const scope = scopes.join(' ');

  let tokens: TokenSet | null = null;
  let status: SessionStatus = 'unknown';
  let inflight: Promise<string | null> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<(s: SessionStatus) => void>();

  function setStatus(next: SessionStatus) {
    if (next === status) return;
    status = next;
    for (const listener of listeners) listener(next);
  }

  function accept(next: TokenSet) {
    // expiresAt comes from the response's expires_in; anchor it to our clock.
    const lifetime = next.expiresAt - Date.now();
    tokens = { ...next, expiresAt: now() + lifetime };
    clearTimeout(timer);
    timer = setTimeout(() => void refresh().catch(() => undefined), Math.max(0, lifetime - REFRESH_AHEAD_MS));
    sessionStorage.removeItem(SIGNED_OUT_KEY);
    if (status === 'signed-in') for (const listener of listeners) listener(status);
    else setStatus('signed-in');
  }

  async function doRefresh(): Promise<string | null> {
    const run = () => refreshGrant(cfg, fetcher);
    const next = locks ? await locks.request(LOCK, run) : await run();
    if (!next) {
      tokens = null;
      clearTimeout(timer);
      setStatus(status === 'signed-in' ? 'expired' : 'signed-out');
      return null;
    }
    accept(next);
    return next.accessToken;
  }

  function refresh(): Promise<string | null> {
    inflight ??= doRefresh().finally(() => {
      inflight = null;
    });
    return inflight;
  }

  return {
    async start(): Promise<'signed-in' | 'signed-out'> {
      return (await refresh()) ? 'signed-in' : 'signed-out';
    },
    /** Completes a sign-in callback with tokens already exchanged. */
    accept,
    refresh,
    async getToken(): Promise<string | null> {
      if (!tokens || tokens.expiresAt - now() < USABLE_MARGIN_MS) return null;
      return tokens.accessToken;
    },
    current: () => tokens,
    status: () => status,
    scopes: () => tokens?.scopes ?? [],
    async signIn(returnTo = window.location.pathname + window.location.search): Promise<void> {
      runBeforeSignIn();
      await beginSignIn(cfg, scope, returnTo, navigate);
    },
    async signOut(): Promise<void> {
      await logout(cfg, fetcher);
      tokens = null;
      clearTimeout(timer);
      sessionStorage.setItem(SIGNED_OUT_KEY, '1');
      setStatus('signed-out');
    },
    wasSignedOut: () => sessionStorage.getItem(SIGNED_OUT_KEY) === '1',
    subscribe(listener: (s: SessionStatus) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      clearTimeout(timer);
      listeners.clear();
    },
  };
}
