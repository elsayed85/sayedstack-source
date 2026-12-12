/**
 * Auth and Content for end-to-end runs, answered inside the browser with page.route: Auth signs in through the
 * real redirect and code exchange (no PKCE check), Content is the same fake the unit tests use, and the site
 * answers draft previews.
 */
import type { Page, Route } from '@playwright/test';
import { FakeContent } from '../test/fake-content';
import { FakeAsk } from '../test/fake-ask';

const AUTH = 'http://auth.test';
const API = 'http://api.test';
const APP = 'http://localhost:4173';
const SITE = 'http://site.test';

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const cors = {
  'access-control-allow-origin': APP,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
};

const b64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

export type Backend = { content: FakeContent; ask: FakeAsk };

export async function installBackend(page: Page, options: { scope: string }): Promise<Backend> {
  const content = new FakeContent();
  const ask = new FakeAsk();
  let signedIn = false;

  const token = () => {
    const user = { sub: 'u1', name: 'Sayed', login: 'elsayed85', picture: null };
    const access = `${b64url({ alg: 'ES256', typ: 'at+jwt' })}.${b64url({ ...user, exp: Math.floor(Date.now() / 1000) + 600 })}.e2e`;
    return { access_token: access, token_type: 'Bearer', expires_in: 600, scope: options.scope };
  };

  await page.route(`${AUTH}/**`, async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === '/authorize') {
      const back = new URL(url.searchParams.get('redirect_uri') ?? `${APP}/auth/callback`);
      back.searchParams.set('code', 'e2e-code');
      back.searchParams.set('state', url.searchParams.get('state') ?? '');
      back.searchParams.set('iss', AUTH);
      return route.fulfill({ status: 302, headers: { location: back.toString() } });
    }
    if (url.pathname === '/token') {
      const form = new URLSearchParams(request.postData() ?? '');
      if (form.get('grant_type') === 'authorization_code') signedIn = true;
      if (!signedIn) return route.fulfill({ status: 400, headers: cors, json: { error: 'invalid_grant' } });
      return route.fulfill({ status: 200, headers: cors, json: token() });
    }
    if (url.pathname === '/logout') {
      signedIn = false;
      return route.fulfill({ status: 204, headers: cors });
    }
    return route.fulfill({ status: 404, headers: cors });
  });

  await page.route(`${API}/**`, async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const type = request.headers()['content-type'] ?? '';
    const body = type.includes('application/json') ? (request.postDataJSON() as unknown) : undefined;
    const url = new URL(request.url());
    const res = url.pathname.startsWith('/ask/')
      ? ask.handle(request.method(), url, body)
      : content.handle(request.method(), url, body);
    if (res.body === undefined) return route.fulfill({ status: res.status, headers: cors });
    return route.fulfill({
      status: res.status,
      headers: { ...cors, 'content-type': res.headers?.['content-type'] ?? 'application/json' },
      body: JSON.stringify(res.body),
    });
  });

  // The site's /preview/{id} (ADR 0018): the draft's title, and the reload the real page does on a refresh.
  await page.route(`${SITE}/**`, async (route: Route) => {
    const id = /^\/preview\/([\w-]+)$/.exec(new URL(route.request().url()).pathname)?.[1];
    const preview = id ? content.previews.get(id) : undefined;
    if (!preview) return route.fulfill({ status: 404, body: 'Not found' });
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><h1>${escapeHtml(preview.post.title)}</h1><script>
        addEventListener('message', (e) => {
          if (e.source === parent && e.data?.type === 'sayedstack:preview-refresh') location.reload();
        });
      </script>`,
    });
  });

  return { content, ask };
}
