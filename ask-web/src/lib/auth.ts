import { publicConfig } from './config';
const PENDING = 'ask:signin';
const LOCK = 'sayedstack-auth-refresh';
export type SessionConfig = { authIssuer: string; siteUrl: string; apiUrl: string };
type TokenResponse = { access_token: string; expires_in: number; scope?: string };
type Pending = { verifier: string; state: string; returnTo: string; createdAt: number };
const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export async function pkce() {
  const verifier = random();
  return {
    verifier,
    challenge: b64(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
    ),
    state: random(),
  };
}
export function safeReturnPath(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return '/';
  const parsed = new URL(path, 'https://ask.invalid');
  return parsed.origin === 'https://ask.invalid'
    ? parsed.pathname + parsed.search + parsed.hash
    : '/';
}
export function createSession(config: SessionConfig = publicConfig, fetcher: typeof fetch = fetch) {
  let accessToken: string | null = null;
  let expiresAt = 0;
  let refreshFlight: Promise<string | null> | null = null;
  let started: Promise<string | null> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((fn) => fn());
  const redirectUri = () => new URL('/auth/callback', config.siteUrl).href;
  async function grant(body: Record<string, string>) {
    const response = await fetcher(`${config.authIssuer}/token`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...body, client_id: 'ask' }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 400 || response.status === 401) {
      accessToken = null;
      expiresAt = 0;
      clearTimeout(timer);
      tell();
      return null;
    }
    if (!response.ok) throw new Error('Sign-in is temporarily unavailable. Please try again.');
    const result = (await response.json()) as TokenResponse;
    if (!result.access_token || !Number.isFinite(result.expires_in) || result.expires_in <= 0)
      throw new Error('Sign-in returned an invalid response.');
    accessToken = result.access_token;
    expiresAt = Date.now() + result.expires_in * 1000;
    clearTimeout(timer);
    timer = setTimeout(
      () => {
        void refresh().catch(() => undefined);
      },
      Math.max(1000, (result.expires_in - 60) * 1000),
    );
    tell();
    return accessToken;
  }
  function refresh(): Promise<string | null> {
    refreshFlight ??= (async () => {
      const task = () => grant({ grant_type: 'refresh_token' });
      return globalThis.navigator?.locks ? await navigator.locks.request(LOCK, task) : await task();
    })().finally(() => {
      refreshFlight = null;
    });
    return refreshFlight;
  }
  return {
    start: () => (started ??= refresh()),
    refresh,
    async token() {
      if (!accessToken) return null;
      if (expiresAt > Date.now() + 15000) return accessToken;
      return refresh();
    },
    signedIn: () => !!accessToken && expiresAt > Date.now(),
    async signIn(returnTo = location.pathname + location.search + location.hash) {
      const p = await pkce();
      sessionStorage.setItem(
        PENDING,
        JSON.stringify({
          verifier: p.verifier,
          state: p.state,
          returnTo: safeReturnPath(returnTo),
          createdAt: Date.now(),
        }),
      );
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: 'ask',
        redirect_uri: redirectUri(),
        code_challenge: p.challenge,
        code_challenge_method: 'S256',
        state: p.state,
        scope: 'account questions:write votes:write',
        resource: new URL(config.apiUrl).origin,
      });
      location.assign(`${config.authIssuer}/authorize?${params}`);
    },
    async complete(url: URL) {
      let pending: Pending | null = null;
      try {
        pending = JSON.parse(sessionStorage.getItem(PENDING) ?? 'null');
      } catch {}
      sessionStorage.removeItem(PENDING);
      if (
        !pending ||
        url.searchParams.get('state') !== pending.state ||
        Date.now() - pending.createdAt > 10 * 60 * 1000
      )
        throw new Error('Sign-in was interrupted. Please try again.');
      if (url.searchParams.has('error'))
        throw new Error('Sign-in was cancelled. You can try again.');
      if (url.searchParams.get('iss') !== config.authIssuer)
        throw new Error('The sign-in response came from a different issuer.');
      const code = url.searchParams.get('code');
      if (!code) throw new Error('Sign-in did not return a code.');
      const result = await grant({
        grant_type: 'authorization_code',
        code,
        code_verifier: pending.verifier,
        redirect_uri: redirectUri(),
      });
      if (!result) throw new Error('Sign-in expired. Please try again.');
      return safeReturnPath(pending.returnTo);
    },
    async signOut() {
      const res = await fetcher(`${config.authIssuer}/revoke`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: 'ask' }),
      });
      if (!res.ok) throw new Error('Sign-out could not finish. Please try again.');
      accessToken = null;
      expiresAt = 0;
      clearTimeout(timer);
      tell();
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose() {
      clearTimeout(timer);
      listeners.clear();
    },
  };
}
let instance: ReturnType<typeof createSession> | undefined;
export const session = () => (instance ??= createSession());
