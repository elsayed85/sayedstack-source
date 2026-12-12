import { http, HttpResponse } from 'msw';
import { FakeContent } from '../fake-content';
import { server } from './server';

export const API = 'https://api.test';

/** Serves a fresh fake Content at API through MSW and returns it, so a test can seed and inspect it. */
export function useFakeContent(): FakeContent {
  const fake = new FakeContent();
  server.use(
    http.all(`${API}/content/*`, async ({ request }) => {
      const url = new URL(request.url);
      let body: unknown;
      const type = request.headers.get('content-type') ?? '';
      if (type.includes('application/json')) body = await request.json();
      else if (type.includes('multipart/form-data')) body = (await request.formData()).get('file');
      const res = fake.handle(request.method, url, body);
      if (res.body === undefined) return new HttpResponse(null, { status: res.status });
      return HttpResponse.json(res.body as never, { status: res.status, headers: res.headers });
    }),
  );
  return fake;
}
