import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeStringify from 'rehype-stringify';

export type PostQuestion = {
  id: string;
  status: 'answered';
  title: string | null;
  question: string;
  answer: { body: string; answered_at: string } | null;
  like_count: number;
};

const markdown = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype)
  .use(rehypeSanitize, {
    ...defaultSchema,
    tagNames: defaultSchema.tagNames?.filter((tag) => tag !== 'img'),
  })
  .use(rehypeStringify);

export const renderAnswer = (body: string) => String(markdown.processSync(body));

/** Optional per-request content: Ask never makes an otherwise readable post unavailable. */
export async function loadPostQuestions(
  postIds: string[],
  apiUrl = process.env.ASK_API_URL || 'http://ask:8000/ask/v1',
  fetcher: typeof fetch = fetch,
): Promise<PostQuestion[] | null> {
  if (!postIds.length) return [];
  try {
    const url = new URL(`${apiUrl.replace(/\/+$/, '')}/questions`);
    for (const id of [...new Set(postIds)].slice(0, 10)) url.searchParams.append('post_id', id);
    url.searchParams.set('status', 'answered');
    url.searchParams.set('sort', 'likes');
    url.searchParams.set('limit', '20');
    const response = await fetcher(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(500),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const result = (await response.json()) as { items: PostQuestion[] };
    return result.items.filter((item) => item.status === 'answered' && item.answer).slice(0, 20);
  } catch {
    return null;
  }
}
