/**
 * One typed client per service (openapi-fetch over the service's generated `paths`), sharing the auth
 * header, one refresh-and-retry on 401, and RFC 9457 errors.
 */
import createClient, { type Client } from 'openapi-fetch';
import { networkProblem, problemFromBody, signedOutProblem } from './problem';

export type TokenSource = {
  /** The current access token, or null when signed out. */
  getToken(): Promise<string | null>;
  /** Refreshes (deduplicated by the session) and returns the new token, or null when that failed. */
  refresh(): Promise<string | null>;
};

export type ApiClient<Paths extends object> = Client<Paths>;

export function authorizedFetch(tokens: TokenSource, fetcher: typeof fetch = (...a) => fetch(...a)) {
  return async (request: Request): Promise<Response> => {
    const send = async (token: string, req: Request) => {
      const headers = new Headers(req.headers);
      headers.set('Authorization', `Bearer ${token}`);
      try {
        return await fetcher(new Request(req, { headers }));
      } catch (error) {
        throw networkProblem(error);
      }
    };
    // Keep an unread copy so the request (and its body) can be sent again after a refresh.
    const retryCopy = request.clone();
    const token = (await tokens.getToken()) ?? (await tokens.refresh());
    if (!token) throw signedOutProblem();
    const response = await send(token, request);
    if (response.status !== 401) return response;
    const fresh = await tokens.refresh();
    if (!fresh) throw signedOutProblem();
    return send(fresh, retryCopy);
  };
}

export function createApiClient<Paths extends object>(
  baseUrl: string,
  tokens: TokenSource,
  fetcher?: typeof fetch,
): ApiClient<Paths> {
  return createClient<Paths>({ baseUrl, fetch: authorizedFetch(tokens, fetcher) });
}

type Result<T> = { data?: T; error?: unknown; response: Response };

/** The data of a successful call; otherwise throws an `ApiProblem`. */
export async function unwrap<T>(call: Promise<Result<T>>): Promise<T> {
  const { data, error, response } = await call;
  if (response.ok && error === undefined) return data as T;
  throw problemFromBody(error, response.status);
}
