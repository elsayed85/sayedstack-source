/**
 * `npm run dev:mock`: the dashboard against an in-browser fake Auth and Content, for trying the UI without the
 * services. Loaded only in Vite's `mock` mode; production builds never include it.
 */
import { FakeContent } from './fake-content';
import { FakeAsk } from './fake-ask';

const API = 'http://api.mock';
const AUTH = 'http://auth.mock';

function b64url(value: object): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function seed(fake: FakeContent) {
  fake.previewsAvailable = false;
  const mcp = fake.addTopic('mcp', 'MCP');
  const agents = fake.addTopic('ai-agents', 'AI agents');
  fake.addTopic('python', 'Python');
  const series = fake.addSeries('mcp-from-scratch', 'MCP from scratch');
  fake.addPost({
    title: 'What MCP servers actually do',
    slug: 'what-mcp-servers-do',
    status: 'published',
    published_at: '2026-12-01T09:00:00Z',
    topic_ids: [mcp.id],
    description: 'A short tour of the protocol: tools, resources and prompts, and who calls what.',
    body_mdx:
      '## Start with the job\n\nAn MCP server exposes tools.\n\n<Callout tone="tip" title="Keep it small">One server, one job.</Callout>\n',
    series: { series_id: series.id, position: 1 },
  });
  fake.addPost({
    title: 'Writing your first MCP tool',
    slug: 'first-mcp-tool',
    topic_ids: [mcp.id],
    series: { series_id: series.id, position: 2 },
    description: 'Build one tool end to end.',
    body_mdx: '## Setup\n\n```ts title="server.ts"\nconst server = new Server();\n```\n',
  });
  fake.addPost({
    title: 'TIL: uv run with inline dependencies',
    slug: 'til-uv-inline-deps',
    kind: 'note',
    topic_ids: [agents.id],
  });
}

export function installMockBackend() {
  const fake = new FakeContent();
  const ask = new FakeAsk();
  ask.seed();
  fake.now = () => new Date().toISOString(); // tests need a fixed clock; trying the UI needs a real one
  seed(fake);
  const realFetch = window.fetch.bind(window);
  const user = { sub: 'u1', name: 'Sayed', login: 'elsayed85', picture: null };
  const token = () =>
    `${b64url({ alg: 'ES256' })}.${b64url({ ...user, exp: Math.floor(Date.now() / 1000) + 600 })}.mock`;

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    await new Promise((r) => setTimeout(r, 120)); // feel like a network
    if (url.origin === AUTH) {
      if (url.pathname === '/token') {
        return Response.json({
          access_token: token(),
          token_type: 'Bearer',
          expires_in: 600,
          scope: 'content:admin ask:admin',
        });
      }
      return new Response(null, { status: 204 });
    }
    if (url.origin === API) {
      const type = request.headers.get('content-type') ?? '';
      const body = type.includes('json')
        ? await request.json()
        : type.includes('multipart')
          ? (await request.formData()).get('file')
          : undefined;
      const res = url.pathname.startsWith('/ask/')
        ? ask.handle(request.method, url, body)
        : fake.handle(request.method, url, body);
      if (res.status === 201 && url.pathname.endsWith('/media') && body instanceof File) {
        const media = res.body as { url: string };
        media.url = URL.createObjectURL(body);
      }
      return res.body === undefined
        ? new Response(null, { status: res.status })
        : Response.json(res.body, { status: res.status, headers: res.headers });
    }
    return realFetch(input, init);
  };
}
