import createClient from 'openapi-fetch';
import type { paths, components } from './schema';
export type Schemas = components['schemas'];
export type Question = Schemas['PublicQuestionOut'];
export type Thread = Schemas['AskerThreadOut'];
export type Topic = Schemas['PublicTopicOut'];
export type CreateThread = Schemas['CreateThreadIn'];
export class ApiProblem extends Error {
  constructor(
    public status: number,
    public type = '',
    message = 'Ask is temporarily unavailable.',
  ) {
    super(message);
    this.name = 'ApiProblem';
  }
}
export function createAskClient(apiUrl: string, fetcher: typeof fetch = fetch) {
  const baseUrl = apiUrl.replace(/\/+$/, '').replace(/\/ask\/v1$/, '');
  return createClient<paths>({ baseUrl, fetch: fetcher });
}
export async function unwrap<T>(
  request: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  let result;
  try {
    result = await request;
  } catch {
    throw new ApiProblem(503);
  }
  if (result.response.ok) return result.data as T;
  const p = result.error as { type?: string; title?: string; detail?: string } | undefined;
  throw new ApiProblem(result.response.status, p?.type, p?.detail || p?.title);
}
export function problemMessage(error: unknown): string {
  if (!(error instanceof ApiProblem))
    return 'Something went wrong. Your message is still here; please try again.';
  if (error.status === 429)
    return 'You have reached the asking limit for now. Your message is still here. Please try again later.';
  if (error.status === 401) return 'Please sign in again to continue. Your message is still here.';
  if (error.status === 404)
    return 'This thread is unavailable. Check your return link or signed-in account.';
  if (error.type.endsWith('post-not-found'))
    return 'The post is no longer published. Please ask a general question instead.';
  if (error.status >= 500)
    return 'Ask is temporarily unavailable. Your message is still here. Please try again shortly.';
  return error.message;
}
