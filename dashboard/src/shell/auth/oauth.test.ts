import { describe, expect, it, vi } from 'vitest';
import { config, jwt, tokenResponse } from '#test/auth-fixtures';
import {
  authorizeUrl,
  beginSignIn,
  completeSignIn,
  createPkce,
  decodeUser,
  refreshGrant,
  s256,
  SignInError,
  SIGNIN_KEY,
} from './oauth';

describe('PKCE', () => {
  it('computes the S256 challenge of RFC 7636 appendix B', async () => {
    expect(await s256('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('creates a 43-character verifier, its challenge and a random state', async () => {
    const pkce = await createPkce();
    expect(pkce.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(pkce.challenge).toBe(await s256(pkce.verifier));
    expect(pkce.state).not.toBe((await createPkce()).state);
  });
});

describe('authorizeUrl', () => {
  it('asks Auth for a code with PKCE, the requested scope and the API as resource', () => {
    const url = new URL(authorizeUrl(config, { challenge: 'ch', state: 'st' }, 'content:admin'));
    expect(url.origin + url.pathname).toBe('https://auth.test/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: 'dashboard',
      redirect_uri: 'https://dash.test/auth/callback',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
      state: 'st',
      scope: 'content:admin',
      resource: 'https://api.test',
    });
  });
});

describe('completeSignIn', () => {
  async function begin() {
    const go = vi.fn();
    await beginSignIn(config, 'content:admin', '/content/posts?status=draft', go);
    const saved = JSON.parse(sessionStorage.getItem(SIGNIN_KEY) ?? '{}') as { state: string };
    return { state: saved.state, url: new URL(go.mock.calls[0]?.[0] as string) };
  }

  it('exchanges the code with the verifier and returns where the user was going', async () => {
    const { state, url } = await begin();
    const fetcher = vi.fn(async () => tokenResponse());
    const result = await completeSignIn(
      config,
      new URL(`https://dash.test/auth/callback?code=c1&state=${state}&iss=https%3A%2F%2Fauth.test`),
      fetcher,
    );
    expect(result.returnTo).toBe('/content/posts?status=draft');
    expect(result.scopes).toEqual(['content:admin']);
    expect(result.user.login).toBe('elsayed85');
    const [target, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(target).toBe('https://auth.test/token');
    expect(init.credentials).toBe('include');
    const body = new URLSearchParams(init.body as string);
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('c1');
    expect(body.get('redirect_uri')).toBe('https://dash.test/auth/callback');
    expect(await s256(body.get('code_verifier') ?? '')).toBe(url.searchParams.get('code_challenge'));
    expect(sessionStorage.getItem(SIGNIN_KEY)).toBeNull();
  });

  it('refuses a callback whose state does not match', async () => {
    await begin();
    await expect(
      completeSignIn(
        config,
        new URL('https://dash.test/auth/callback?code=c&state=other&iss=https%3A%2F%2Fauth.test'),
      ),
    ).rejects.toThrow(new SignInError('Sign-in was interrupted. Try again.'));
  });

  it('refuses a callback from another issuer', async () => {
    const { state } = await begin();
    await expect(
      completeSignIn(
        config,
        new URL(`https://dash.test/auth/callback?code=c&state=${state}&iss=https%3A%2F%2Fevil.test`),
      ),
    ).rejects.toThrow(/didn't come from the sign-in server/);
  });

  it('explains a refused sign-in', async () => {
    const { state } = await begin();
    await expect(
      completeSignIn(config, new URL(`https://dash.test/auth/callback?error=access_denied&state=${state}`)),
    ).rejects.toThrow('Sign-in was cancelled.');
  });
});

describe('refreshGrant', () => {
  it('sends only the client id: the refresh token travels in the cookie', async () => {
    const fetcher = vi.fn(async () => tokenResponse());
    await refreshGrant(config, fetcher);
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.credentials).toBe('include');
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toEqual({
      grant_type: 'refresh_token',
      client_id: 'dashboard',
    });
  });

  it('returns null when Auth answers invalid_grant (signed out)', async () => {
    const fetcher = vi.fn(
      async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }),
    );
    expect(await refreshGrant(config, fetcher)).toBeNull();
  });

  it('treats an empty granted scope as no scopes', async () => {
    const fetcher = vi.fn(async () => tokenResponse(''));
    expect((await refreshGrant(config, fetcher))?.scopes).toEqual([]);
  });
});

describe('decodeUser', () => {
  it('reads display claims from the token without trusting them for anything else', () => {
    expect(
      decodeUser(jwt({ sub: 's', name: 'Sayed', login: 'elsayed85', picture: 'https://a/p.png' })),
    ).toEqual({
      sub: 's',
      name: 'Sayed',
      login: 'elsayed85',
      picture: 'https://a/p.png',
    });
  });

  it('survives a malformed token', () => {
    expect(decodeUser('nonsense').login).toBe('');
  });
});
