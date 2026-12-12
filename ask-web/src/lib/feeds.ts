import { serverApi } from './ask/server';
import { unwrap, type Question } from './ask/client';
import { pageUrl } from './config';
import { renderMarkdown } from './markdown';
export const xml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!,
  );
export async function allQuestions(): Promise<Question[]> {
  const api = serverApi();
  const items: Question[] = [];
  let cursor: string | undefined;
  const seen = new Set<string>();
  do {
    const page = await unwrap(
      api.GET('/ask/v1/questions', {
        params: { query: { status: 'answered', limit: 100, cursor } },
      }),
    );
    items.push(...page.items);
    cursor = page.next_cursor ?? undefined;
    if (cursor) {
      if (seen.has(cursor)) throw new Error('Invalid pagination');
      seen.add(cursor);
    }
  } while (cursor);
  return items;
}
export function rss(items: Question[]) {
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Ask Sayed</title><link>${xml(pageUrl('/'))}</link><description>Public questions answered by Sayed.</description>${items
    .filter((q) => q.answer)
    .map(
      (q) =>
        `<item><title>${xml(q.title || q.question)}</title><link>${xml(pageUrl(`/q/${q.id}`))}</link><guid isPermaLink="true">${xml(pageUrl(`/q/${q.id}`))}</guid><pubDate>${new Date(q.answer!.answered_at).toUTCString()}</pubDate><description>${xml(renderMarkdown(q.answer!.body))}</description></item>`,
    )
    .join('')}</channel></rss>`;
}
