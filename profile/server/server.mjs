// Production server: Astro's Node handler (prerendered files, /_astro assets, request-rendered blog pages)
// behind the response headers nginx used to set, a dependency-free /health route, the redirects for pages
// removed in the December 2026 redesign, and a graceful shutdown. See docs/DEPLOYMENT.md.
import http from 'node:http';

process.env.ASTRO_NODE_AUTOSTART = 'disabled';

export const securityHeaders = {
  'Content-Security-Policy':
    "base-uri 'self'; connect-src 'self' https://api.sayedstack.com; frame-ancestors 'none'",
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
};

// Draft previews (ADR 0018) are framed by the dashboard, and only by it. Every other page refuses framing.
export const previewHeaders = {
  'Content-Security-Policy': "base-uri 'self'; frame-ancestors https://dashboard.sayedstack.com",
  'X-Robots-Tag': 'noindex',
};

// Build assets have content hashes in their names, so they never change (nginx sent the same header).
const IMMUTABLE = 'public, max-age=31536000, immutable';

const REMOVED_PAGE = /^\/((?:de|ar|ar-gulf|ar-eg)\/)?(?:about|work)(?:\/.*)?$/;

export function checkConfig(env = process.env) {
  const value = env.CONTENT_API_URL?.trim();
  if (!value) return;
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.search || url.hash) {
    throw new Error('CONTENT_API_URL must be an http(s) URL like http://content:8000/content/v1');
  }
}

/** Wraps the Astro handler; exported for tests. */
export function createListener(astroHandler) {
  return (req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    for (const [name, value] of Object.entries(securityHeaders)) res.setHeader(name, value);
    if (path.startsWith('/preview/')) {
      res.removeHeader('X-Frame-Options');
      for (const [name, value] of Object.entries(previewHeaders)) res.setHeader(name, value);
    }
    if (path === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end('{"status":"ok"}');
      return;
    }
    const removed = REMOVED_PAGE.exec(path);
    if (removed) {
      res.writeHead(301, { Location: `/${removed[1] ?? ''}` });
      res.end();
      return;
    }
    if (path.startsWith('/_astro/')) {
      // Astro's static handler sends `max-age=0`; keep the long cache for hashed assets.
      const setHeader = res.setHeader.bind(res);
      res.setHeader = (name, value) =>
        name.toLowerCase() === 'cache-control' ? res : setHeader(name, value);
      setHeader('Cache-Control', IMMUTABLE);
    }
    astroHandler(req, res);
  };
}

async function main() {
  checkConfig();
  const { handler } = await import('../dist/server/entry.mjs');
  const port = Number(process.env.PORT ?? 4321);
  const host = process.env.HOST ?? '0.0.0.0';
  const server = http.createServer(createListener(handler));
  // Traefik keeps connections open; stay above its idle timeout so it never reuses a closed socket.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.listen(port, host, () => {
    console.log(JSON.stringify({ level: 'info', msg: 'listening', host, port }));
  });
  const stop = (signal) => {
    console.log(JSON.stringify({ level: 'info', msg: 'shutting down', signal }));
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
