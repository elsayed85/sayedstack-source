import { http, HttpResponse } from 'msw';
import { FakeAsk } from '../fake-ask';
import { server } from './server';
export function useFakeAsk() {
  const fake = new FakeAsk();
  server.use(
    http.all('https://api.test/ask/*', async ({ request }) => {
      const body = request.headers.get('content-type')?.includes('json') ? await request.json() : undefined;
      const result = fake.handle(request.method, new URL(request.url), body);
      return result.body === undefined
        ? new HttpResponse(null, { status: result.status })
        : HttpResponse.json(result.body as never, { status: result.status });
    }),
  );
  return fake;
}
