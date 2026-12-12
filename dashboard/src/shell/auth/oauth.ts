/**
 * Authorization code + PKCE against Auth, following auth/docs/client-integration.md. The refresh token lives
 * in Auth's HttpOnly `__Host-rt_dashboard` cookie, so token calls send cookies and never a refresh token.
 */
import type { Config } from '../config';
import { networkProblem, problemFromResponse } from '../api/problem';

export const SIGNIN_KEY = 'dashboard.signin';

export type User = { sub: string; name: string; login: string; picture: string | null };
export type TokenSet = { accessToken: string; expiresAt: number; scopes: string[]; user: User };

export class SignInError extends Error {
  override readonly name = 'SignInError';
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const randomString = (size: number) => base64url(crypto.getRandomValues(new Uint8Array(size)));

export async function s256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

export async function createPkce(): Promise<{ verifier: string; challenge: string; state: string }> {
  const verifier = randomString(32);
  return { verifier, challenge: await s256(verifier), state: randomString(16) };
}

export function authorizeUrl(cfg: Config, pkce: { challenge: string; state: string }, scope: string): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    code_challenge: pkce.challenge,
    code_challenge_method: 'S256',
    state: pkce.state,
    scope,
    resource: cfg.apiBase,
  });
  return `${cfg.authIssuer}/authorize?${params}`;
}

type Pending = { verifier: string; state: string; returnTo: string };

export async function beginSignIn(
  cfg: Config,
  scope: string,
  returnTo: string,
  navigate: (url: string) => void,
): Promise<void> {
  const pkce = await createPkce();
  const pending: Pending = { verifier: pkce.verifier, state: pkce.state, returnTo };
  sessionStorage.setItem(SIGNIN_KEY, JSON.stringify(pending));
  navigate(authorizeUrl(cfg, pkce, scope));
}

function readPending(): Pending | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(SIGNIN_KEY) ?? 'null') as Pending | null;
    return value && typeof value.state === 'string' && typeof value.verifier === 'string' ? value : null;
  } catch {
    return null;
  }
}

/** Only same-app paths, so a crafted state can't send the user elsewhere after sign-in. */
const safePath = (path: string) => (path.startsWith('/') && !path.startsWith('//') ? path : '/');

export async function completeSignIn(
  cfg: Config,
  url: URL,
  fetcher: typeof fetch = (...a) => fetch(...a),
): Promise<TokenSet & { returnTo: string }> {
  const pending = readPending();
  sessionStorage.removeItem(SIGNIN_KEY);
  const params = url.searchParams;
  if (!pending || params.get('state') !== pending.state) {
    throw new SignInError('Sign-in was interrupted. Try again.');
  }
  const error = params.get('error');
  if (error) {
    throw new SignInError(
      error === 'access_denied'
        ? 'Sign-in was cancelled.'
        : `Sign-in failed: ${params.get('error_description') ?? error}.`,
    );
  }
  if (params.get('iss') !== cfg.authIssuer) {
    throw new SignInError("The sign-in answer didn't come from the sign-in server. Try again.");
  }
  const code = params.get('code');
  if (!code) throw new SignInError('Sign-in was interrupted. Try again.');
  const tokens = await tokenCall(
    cfg,
    {
      grant_type: 'authorization_code',
      client_id: cfg.clientId,
      code,
      redirect_uri: cfg.redirectUri,
      code_verifier: pending.verifier,
    },
    fetcher,
  );
  if (!tokens) throw new SignInError('Sign-in expired before it finished. Try again.');
  return { ...tokens, returnTo: safePath(pending.returnTo) };
}

/** A new access token from the refresh cookie, or null when Auth says the browser is signed out. */
export function refreshGrant(
  cfg: Config,
  fetcher: typeof fetch = (...a) => fetch(...a),
): Promise<TokenSet | null> {
  return tokenCall(cfg, { grant_type: 'refresh_token', client_id: cfg.clientId }, fetcher);
}

async function tokenCall(
  cfg: Config,
  body: Record<string, string>,
  fetcher: typeof fetch,
): Promise<TokenSet | null> {
  let res: Response;
  try {
    res = await fetcher(`${cfg.authIssuer}/token`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams(body).toString(),
    });
  } catch (error) {
    throw networkProblem(error);
  }
  if (res.status === 400 || res.status === 401) return null;
  if (!res.ok) throw new SignInError(`The sign-in server answered with an error (${res.status}).`);
  const json = (await res.json()) as { access_token: string; expires_in: number; scope?: string };
  return {
    accessToken: json.access_token,
    expiresAt: Date.now() + json.expires_in * 1000,
    scopes: (json.scope ?? '').split(' ').filter(Boolean),
    user: decodeUser(json.access_token),
  };
}

/**
 * Ends Auth's session for this browser. Throws when that didn't happen: the refresh cookie would still be good,
 * and the next page load would sign straight back in, so pretending to be signed out would mislead.
 */
export async function logout(cfg: Config, fetcher: typeof fetch = (...a) => fetch(...a)): Promise<void> {
  let res: Response;
  try {
    res = await fetcher(`${cfg.authIssuer}/logout`, { method: 'POST', credentials: 'include' });
  } catch (error) {
    throw networkProblem(error);
  }
  if (!res.ok) throw await problemFromResponse(res);
}

/** Display claims only. The API verifies tokens; the dashboard never trusts these for access. */
export function decodeUser(token: string): User {
  try {
    const payload = token.split('.')[1] ?? '';
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const claims = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(json, (c) => c.charCodeAt(0))),
    ) as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === 'string' ? v : '');
    return {
      sub: text(claims.sub),
      name: text(claims.name) || text(claims.login),
      login: text(claims.login),
      picture: typeof claims.picture === 'string' ? claims.picture : null,
    };
  } catch {
    return { sub: '', name: '', login: '', picture: null };
  }
}
