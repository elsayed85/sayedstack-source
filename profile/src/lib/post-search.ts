/**
 * Post search for the site's search dialog (ADR 0014). Posts render on request, so Pagefind (built from the
 * prerendered pages) cannot index them; the server lists a language's posts as small entries and the
 * dialog matches them in the browser. This matches titles, descriptions, topics and tags, not full text.
 */
import type { PostSummary } from './content/mapping.ts';

export type PostSearchEntry = {
  title: string;
  description: string;
  path: string;
  kind: PostSummary['kind'];
  /** Topic names and tags. */
  terms: string[];
  /** Publication day, YYYY-MM-DD. */
  date: string;
};

export function searchEntries(posts: PostSummary[]): PostSearchEntry[] {
  return posts
    .filter((post) => !post.seo.noindex)
    .map((post) => ({
      title: post.title,
      description: post.description,
      path: post.path,
      kind: post.kind,
      terms: [...post.topics.map((topic) => topic.name), ...post.tags],
      date: post.publishedAt.toISOString().slice(0, 10),
    }));
}

/** Lower case without diacritics, so "evaluation" finds "Évaluation". Arabic letters are kept. */
const fold = (text: string) => text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase();

const newestFirst = (a: PostSearchEntry, b: PostSearchEntry) => b.date.localeCompare(a.date);

/** Posts where every query word appears; title hits rank above term hits, which rank above description. */
export function matchPosts(entries: PostSearchEntry[], query: string): PostSearchEntry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...entries].sort(newestFirst);
  const scored: { entry: PostSearchEntry; score: number }[] = [];
  for (const entry of entries) {
    const title = fold(entry.title);
    const terms = fold(entry.terms.join(' '));
    const description = fold(entry.description);
    let score = 0;
    for (const word of words) {
      const hit = title.includes(word)
        ? 3
        : terms.includes(word)
          ? 2
          : description.includes(word)
            ? 1
            : 0;
      if (!hit) {
        score = 0;
        break;
      }
      score += hit;
    }
    if (score) scored.push({ entry, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || newestFirst(a.entry, b.entry))
    .map((item) => item.entry);
}
