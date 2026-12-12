/**
 * Serves the fixture Content API: `node tests/fixtures/content-api/server.ts` (port from FIXTURE_API_PORT,
 * default 4330). Point the site at it with CONTENT_API_URL=http://127.0.0.1:4330/content/v1.
 */
import { createServer } from 'node:http';
import { handle } from './api.ts';

const port = Number(process.env.FIXTURE_API_PORT ?? 4330);
const host = process.env.FIXTURE_API_HOST ?? '127.0.0.1';

createServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  const url = new URL(request.url ?? '/', `http://${host}:${port}`);
  if (url.pathname === '/health') {
    response.writeHead(200, { 'content-type': 'application/json' }).end('{"status":"ok"}');
    return;
  }
  const { status, body } = handle(
    request.method ?? 'GET',
    url,
    text ? JSON.parse(text) : undefined,
  );
  if (status === 204 || body === null) {
    response.writeHead(status).end();
    return;
  }
  const type = status >= 400 ? 'application/problem+json' : 'application/json';
  response.writeHead(status, { 'content-type': type }).end(JSON.stringify(body));
}).listen(port, host, () => {
  console.log(`Fixture Content API on http://${host}:${port}/content/v1`);
});
