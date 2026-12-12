import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '#test/msw/server';
import { createApiClient, unwrap, type TokenSource } from './client';
import { ApiProblem } from './problem';

type Paths = {
  '/things': {
    get: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody?: never;
      responses: {
        200: { headers: Record<string, unknown>; content: { 'application/json': { ok: boolean } } };
      };
    };
    post: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody: { content: { 'application/json': { name: string } } };
      responses: {
        201: { headers: Record<string, unknown>; content: { 'application/json': { name: string } } };
      };
    };
  };
};

const BASE = 'https://api.test';

function tokens(
  initial: string | null = 't1',
  next: string | null = 't2',
): TokenSource & { refreshed: number } {
  let current = initial;
  const source = {
    refreshed: 0,
    getToken: async () => current,
    refresh: async () => {
      source.refreshed += 1;
      current = next;
      return current;
    },
  };
  return source;
}

describe('createApiClient', () => {
  it('sends the access token as a bearer', async () => {
    let auth: string | null = null;
    server.use(
      http.get(`${BASE}/things`, ({ request }) => {
        auth = request.headers.get('authorization');
        return HttpResponse.json({ ok: true });
      }),
    );
    const client = createApiClient<Paths>(BASE, tokens());
    expect(await unwrap(client.GET('/things'))).toEqual({ ok: true });
    expect(auth).toBe('Bearer t1');
  });

  it('refreshes once after a 401 and retries the same request with its body', async () => {
    const seen: string[] = [];
    server.use(
      http.post(`${BASE}/things`, async ({ request }) => {
        const body = (await request.json()) as { name: string };
        seen.push(`${request.headers.get('authorization')} ${body.name}`);
        return request.headers.get('authorization') === 'Bearer t2'
          ? HttpResponse.json(body, { status: 201 })
          : HttpResponse.json({ type: 'x/invalid-token', title: 'Expired', status: 401 }, { status: 401 });
      }),
    );
    const source = tokens();
    const client = createApiClient<Paths>(BASE, source);
    expect(await unwrap(client.POST('/things', { body: { name: 'a' } }))).toEqual({ name: 'a' });
    expect(seen).toEqual(['Bearer t1 a', 'Bearer t2 a']);
    expect(source.refreshed).toBe(1);
  });

  it('gives up with a 401 problem when the refreshed token is refused too', async () => {
    server.use(
      http.get(`${BASE}/things`, () =>
        HttpResponse.json({ type: 'x/invalid-token', title: 'Expired', status: 401 }, { status: 401 }),
      ),
    );
    const source = tokens();
    const error = await unwrap(createApiClient<Paths>(BASE, source).GET('/things')).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiProblem);
    expect((error as ApiProblem).status).toBe(401);
    expect(source.refreshed).toBe(1);
  });

  it('does not call the API without a token when refresh fails', async () => {
    const handler = vi.fn(() => HttpResponse.json({ ok: true }));
    server.use(http.get(`${BASE}/things`, handler));
    const error = await unwrap(createApiClient<Paths>(BASE, tokens(null, null)).GET('/things')).catch(
      (e: unknown) => e,
    );
    expect((error as ApiProblem).status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
  });

  it('throws the API problem with its request id', async () => {
    server.use(
      http.get(`${BASE}/things`, () =>
        HttpResponse.json(
          { type: 'x/invalid-post', title: 'The post is not valid', status: 422, request_id: 'r9' },
          { status: 422, headers: { 'content-type': 'application/problem+json' } },
        ),
      ),
    );
    const error = (await unwrap(createApiClient<Paths>(BASE, tokens()).GET('/things')).catch(
      (e: unknown) => e,
    )) as ApiProblem;
    expect(error.slug).toBe('invalid-post');
    expect(error.requestId).toBe('r9');
  });

  it('turns a failed connection into a network-error problem', async () => {
    server.use(http.get(`${BASE}/things`, () => HttpResponse.error()));
    const error = (await unwrap(createApiClient<Paths>(BASE, tokens()).GET('/things')).catch(
      (e: unknown) => e,
    )) as ApiProblem;
    expect(error.slug).toBe('network-error');
  });
});
