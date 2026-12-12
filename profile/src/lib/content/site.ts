/**
 * The Content client the site's server uses. `CONTENT_API_URL` picks the API (production: Content on the
 * internal Docker network, ADR 0014). In development without it, the fixture API answers in-process, so
 * `make run` works offline; set CONTENT_API_URL to read the live API instead.
 */
import { createContentClient, type ContentClient } from './client.ts';

export const PUBLIC_CONTENT_API = 'https://api.sayedstack.com/content/v1';

export function parseContentApiUrl(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  const url = new URL(value.trim());
  if (!['http:', 'https:'].includes(url.protocol) || url.search || url.hash) {
    throw new Error('CONTENT_API_URL must be an http(s) URL like https://host/content/v1');
  }
  return url.toString().replace(/\/+$/, '');
}

let client: Promise<ContentClient> | undefined;

async function create(): Promise<ContentClient> {
  const configured = parseContentApiUrl(process.env.CONTENT_API_URL);
  if (configured) return createContentClient({ baseUrl: configured });
  if (import.meta.env.DEV) {
    const { handle } = await import('../../../tests/fixtures/content-api/api.ts');
    return createContentClient({
      baseUrl: 'http://fixture.local/content/v1',
      fetch: async (input) => {
        const { status, body } = handle('GET', new URL(String(input)));
        return new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        });
      },
    });
  }
  return createContentClient({ baseUrl: PUBLIC_CONTENT_API });
}

export function content(): Promise<ContentClient> {
  client ??= create();
  return client;
}
