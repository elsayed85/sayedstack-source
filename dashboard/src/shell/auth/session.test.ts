import { describe, expect, it, vi } from 'vitest';
import { config, tokenResponse } from '#test/auth-fixtures';
import { createSession } from './session';
import { onBeforeSignIn, stashEdits, takeStash } from './stash';

function deps(responses: (() => Response | Promise<Response>)[]) {
  const fetcher = vi.fn(async () => {
    const next = responses.shift();
    if (!next) throw new Error('unexpected fetch');
    return next();
  });
  return { fetch: fetcher as unknown as typeof fetch, navigate: vi.fn(), now: () => 1_000_000 };
}

const invalidGrant = () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });

describe('session', () => {
  it('starts signed in when the refresh cookie is still good', async () => {
    const d = deps([() => tokenResponse()]);
    const session = createSession(config, ['content:admin'], d);
    expect(await session.start()).toBe('signed-in');
    expect(await session.getToken()).toMatch(/\./);
    expect(session.current()?.user.name).toBe('Sayed');
  });

  it('starts signed out when Auth has no session for this browser', async () => {
    const session = createSession(config, ['content:admin'], deps([invalidGrant]));
    expect(await session.start()).toBe('signed-out');
    expect(await session.getToken()).toBeNull();
  });

  it('runs one refresh for many concurrent callers', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const d = deps([async () => (await gate, tokenResponse())]);
    const session = createSession(config, ['content:admin'], d);
    const calls = Promise.all([1, 2, 3, 4, 5].map(() => session.refresh()));
    release();
    const tokens = await calls;
    expect(new Set(tokens).size).toBe(1);
    expect(d.fetch).toHaveBeenCalledTimes(1);
  });

  it('serialises refreshes across tabs with a Web Lock', async () => {
    const request = vi.fn(async (_name: string, cb: () => Promise<unknown>) => cb());
    const session = createSession(config, ['content:admin'], {
      ...deps([() => tokenResponse()]),
      locks: { request } as unknown as LockManager,
    });
    await session.refresh();
    expect(request).toHaveBeenCalledWith('sayedstack-dashboard-auth-refresh', expect.any(Function));
  });

  it('reports an expired session when a refresh fails after signing in', async () => {
    const session = createSession(config, ['content:admin'], deps([() => tokenResponse(), invalidGrant]));
    await session.start();
    const seen: string[] = [];
    session.subscribe((s) => seen.push(s));
    expect(await session.refresh()).toBeNull();
    expect(session.status()).toBe('expired');
    expect(seen).toContain('expired');
  });

  it('treats a token close to expiry as missing so callers refresh first', async () => {
    let now = 1_000_000;
    const session = createSession(config, ['content:admin'], {
      ...deps([() => tokenResponse('content:admin', 600)]),
      now: () => now,
    });
    await session.start();
    now += 590_000;
    expect(await session.getToken()).toBeNull();
  });

  it('refreshes by itself a minute before the token expires', async () => {
    vi.useFakeTimers();
    try {
      const d = deps([() => tokenResponse('content:admin', 600), () => tokenResponse('content:admin', 600)]);
      const session = createSession(config, ['content:admin'], { ...d, now: () => Date.now() });
      await session.start();
      await vi.advanceTimersByTimeAsync(539_000);
      expect(d.fetch).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(d.fetch).toHaveBeenCalledTimes(2);
      session.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('stashes unsaved edits before leaving for sign-in', async () => {
    const d = deps([]);
    const session = createSession(config, ['content:admin'], d);
    const off = onBeforeSignIn(() => stashEdits('post:1', { title: 'Half written' }));
    await session.signIn('/content/posts/1');
    off();
    expect(d.navigate).toHaveBeenCalledWith(expect.stringContaining('https://auth.test/authorize?'));
    expect(takeStash('post:1')).toEqual({ title: 'Half written' });
    expect(takeStash('post:1')).toBeNull();
  });

  it('signs out at Auth, forgets the token and remembers not to sign in again by itself', async () => {
    const d = deps([() => tokenResponse(), () => new Response(null, { status: 204 })]);
    const session = createSession(config, ['content:admin'], d);
    await session.start();
    await session.signOut();
    expect(d.fetch).toHaveBeenLastCalledWith(
      'https://auth.test/logout',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
    expect(session.status()).toBe('signed-out');
    expect(session.wasSignedOut()).toBe(true);
  });

  it('stays signed in and says so when Auth refuses to end its session', async () => {
    const forbidden = () => new Response(JSON.stringify({ title: 'Forbidden' }), { status: 403 });
    const session = createSession(config, ['content:admin'], deps([() => tokenResponse(), forbidden]));
    await session.start();
    await expect(session.signOut()).rejects.toMatchObject({ status: 403 });
    expect(session.status()).toBe('signed-in');
    expect(session.wasSignedOut()).toBe(false);
  });

  it('stays signed in when Auth can’t be reached to sign out', async () => {
    const offline = () => Promise.reject(new TypeError('Failed to fetch'));
    const session = createSession(config, ['content:admin'], deps([() => tokenResponse(), offline]));
    await session.start();
    await expect(session.signOut()).rejects.toBeTruthy();
    expect(session.status()).toBe('signed-in');
  });
});
