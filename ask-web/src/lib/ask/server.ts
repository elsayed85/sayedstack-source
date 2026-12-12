import { createAskClient, unwrap, ApiProblem } from './client';
export function serverApi() {
  return createAskClient(process.env.ASK_API_URL || 'http://ask:8000/ask/v1', (input, init) =>
    fetch(input, { ...init, cache: 'no-store', signal: AbortSignal.timeout(3000) }),
  );
}
export async function loadHome(url: URL, topic?: string) {
  const api = serverApi();
  const sort = url.searchParams.get('sort') === 'likes' ? 'likes' : 'newest';
  const cursor = url.searchParams.get('cursor') || undefined;
  const [questions, topics] = await Promise.all([
    unwrap(
      api.GET('/ask/v1/questions', {
        params: { query: { status: 'answered', sort, topic, cursor, limit: 20 } },
      }),
    ),
    unwrap(api.GET('/ask/v1/topics')),
  ]);
  if (topic && !topics.some((t) => t.slug === topic)) throw new ApiProblem(404);
  return { questions, topics, sort, topic };
}
