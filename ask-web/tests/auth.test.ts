import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { createSession, pkce, safeReturnPath } from '../src/lib/auth';
const cfg = {
  authIssuer: 'https://auth.test',
  apiUrl: 'https://api.test/ask/v1',
  siteUrl: 'https://ask.test',
};
beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
    removeItem: (k: string) => values.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());
it('creates S256 PKCE and refuses external return paths', async () => {
  const p = await pkce();
  expect(p.verifier).toHaveLength(43);
  expect(p.challenge).toHaveLength(43);
  expect(p.state).toHaveLength(43);
  expect(safeReturnPath('//elsewhere.test')).toBe('/');
  expect(safeReturnPath('/\\elsewhere.test')).toBe('/');
  expect(safeReturnPath('/t#private')).toBe('/t#private');
});
it('rejects a callback from the wrong issuer without exchanging its code', async () => {
  sessionStorage.setItem(
    'ask:signin',
    JSON.stringify({ verifier: 'secret', state: 'state', createdAt: Date.now(), returnTo: '/' }),
  );
  const fetcher = vi.fn();
  const session = createSession(cfg, fetcher);
  await expect(
    session.complete(
      new URL('https://ask.test/auth/callback?state=state&iss=https://evil.test&code=x'),
    ),
  ).rejects.toThrow('different issuer');
  expect(fetcher).not.toHaveBeenCalled();
});
it('deduplicates silent refresh and keeps the token in memory', async () => {
  const fetcher = vi.fn(async () =>
    Response.json({ access_token: 'access-only', expires_in: 600, scope: 'account' }),
  );
  const s = createSession(cfg, fetcher);
  await Promise.all([s.start(), s.start()]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(await s.token()).toBe('access-only');
  expect(sessionStorage.getItem('access_token')).toBeNull();
  s.dispose();
});
