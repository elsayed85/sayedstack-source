import assert from 'node:assert/strict';
import test from 'node:test';
import { checkConfig, createListener, securityHeaders } from '../server/server.mjs';

type Recorded = { status?: number; headers: Record<string, unknown>; body?: string };

/** Calls the listener with a minimal request and a response that records what was sent. */
function call(url: string, astro?: (req: unknown, res: FakeResponse) => void): Recorded {
  const recorded: Recorded = { headers: {} };
  const res = new FakeResponse(recorded);
  createListener(astro ?? (() => res.end('astro')))({ url } as never, res as never);
  return recorded;
}

class FakeResponse {
  recorded: Recorded;
  constructor(recorded: Recorded) {
    this.recorded = recorded;
  }
  removeHeader(name: string) {
    delete this.recorded.headers[name.toLowerCase()];
  }
  setHeader(name: string, value: unknown) {
    this.recorded.headers[name.toLowerCase()] = value;
    return this;
  }
  writeHead(status: number, headers: Record<string, unknown> = {}) {
    this.recorded.status = status;
    for (const [name, value] of Object.entries(headers)) this.setHeader(name, value);
    return this;
  }
  end(body?: string) {
    this.recorded.body = body;
  }
}

test('every response carries the security headers', () => {
  const recorded = call('/blog/');
  for (const [name, value] of Object.entries(securityHeaders)) {
    assert.equal(recorded.headers[name.toLowerCase()], value);
  }
  assert.equal(recorded.body, 'astro');
  assert.match(
    String(recorded.headers['content-security-policy']),
    /connect-src 'self' https:\/\/api\.sayedstack\.com/,
  );
});

test('health answers without touching Astro', () => {
  const recorded = call('/health', () => assert.fail('Astro must not run'));
  assert.equal(recorded.status, 200);
  assert.equal(recorded.body, '{"status":"ok"}');
});

test('removed pages redirect to the home page in their language', () => {
  assert.equal(call('/about/').headers.location, '/');
  assert.equal(call('/de/work/x').headers.location, '/de/');
  assert.equal(call('/about/').status, 301);
});

test('hashed build assets are cached for a year even when Astro says otherwise', () => {
  const recorded = call('/_astro/app.abc123.css', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=0');
    res.end('css');
  });
  assert.equal(recorded.headers['cache-control'], 'public, max-age=31536000, immutable');
  const page = call('/blog/', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.end('page');
  });
  assert.equal(page.headers['cache-control'], 'no-cache');
});

test('a malformed CONTENT_API_URL stops the server at start', () => {
  assert.throws(() => checkConfig({ CONTENT_API_URL: 'ftp://content' }));
  assert.doesNotThrow(() => checkConfig({ CONTENT_API_URL: 'http://content:8000/content/v1' }));
  assert.doesNotThrow(() => checkConfig({}));
});

test('only draft previews may be framed, and only by the dashboard', () => {
  const preview = call('/preview/abc?x=1');
  assert.equal(
    preview.headers['content-security-policy'],
    "base-uri 'self'; frame-ancestors https://dashboard.sayedstack.com",
  );
  assert.equal(preview.headers['x-frame-options'], undefined);
  assert.equal(preview.headers['x-robots-tag'], 'noindex');
  for (const path of ['/blog/', '/previewer/', '/preview']) {
    assert.equal(call(path).headers['x-frame-options'], 'DENY');
    assert.match(String(call(path).headers['content-security-policy']), /frame-ancestors 'none'/);
  }
});
