/**
 * Responses for request-rendered pages when Content cannot serve them (ADR 0013): `503` with a static page
 * and `Retry-After` while Content is unreachable; a plain `404` (Astro then renders the site's 404 page)
 * for things that do not exist.
 */
import unavailablePage from '../../errors/content-unavailable.html?raw';
import { ContentRequestError, ContentUnavailableError } from './client';

export const RETRY_AFTER_SECONDS = 30;

export function unavailable(): Response {
  return new Response(unavailablePage, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Retry-After': String(RETRY_AFTER_SECONDS),
      'Cache-Control': 'no-store',
    },
  });
}

export const notFound = () => new Response(null, { status: 404 });

/**
 * Runs a page's Content reads. An outage becomes the 503 page; a request Content rejects as invalid (a
 * mangled cursor or slug) becomes a 404. Anything else is a bug and propagates.
 */
export async function withContent<T>(load: () => Promise<T>): Promise<T | Response> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof ContentUnavailableError) {
      console.error(
        JSON.stringify({ level: 'warn', msg: 'content unavailable', error: String(error) }),
      );
      return unavailable();
    }
    if (error instanceof ContentRequestError && (error.status === 400 || error.status === 422)) {
      return notFound();
    }
    throw error;
  }
}
