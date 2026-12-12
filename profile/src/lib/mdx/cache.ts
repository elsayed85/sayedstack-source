/**
 * Rendered post bodies kept in memory (ADR 0013, 0014). The key is the post id plus a SHA-256 of the body,
 * so any edit makes a new key and a cached body can never be stale. Bounded by bytes, least recently used
 * out first; a post's previous version is dropped when its new version is stored.
 */
import { createHash } from 'node:crypto';
import type { Heading } from './prepare.ts';

export type RenderedBody = { html: string; headings: Heading[] };

export const bodyCacheKey = (postId: string, body: string) =>
  `${postId}:${createHash('sha256').update(body).digest('base64url')}`;

const sizeOf = (entry: RenderedBody) =>
  2 *
  (entry.html.length + entry.headings.reduce((sum, h) => sum + h.text.length + h.slug.length, 0));

export class BodyCache {
  readonly maxBytes: number;
  #entries = new Map<string, { value: RenderedBody; bytes: number; owner?: string }>();
  #owners = new Map<string, string>();
  #bytes = 0;

  constructor(maxBytes: number) {
    this.maxBytes = maxBytes;
  }

  get size(): number {
    return this.#entries.size;
  }

  get(key: string): RenderedBody | undefined {
    const found = this.#entries.get(key);
    if (!found) return undefined;
    this.#entries.delete(key);
    this.#entries.set(key, found);
    return found.value;
  }

  /** `owner` (the post id) lets a new version replace the previous one straight away. */
  set(key: string, value: RenderedBody, owner?: string): void {
    const bytes = sizeOf(value);
    if (bytes > this.maxBytes) return;
    if (owner) {
      const previous = this.#owners.get(owner);
      if (previous && previous !== key) this.#delete(previous);
      this.#owners.set(owner, key);
    }
    this.#delete(key);
    this.#entries.set(key, { value, bytes, owner });
    this.#bytes += bytes;
    for (const [oldest] of this.#entries) {
      if (this.#bytes <= this.maxBytes) break;
      this.#delete(oldest);
    }
  }

  #delete(key: string): void {
    const found = this.#entries.get(key);
    if (!found) return;
    this.#entries.delete(key);
    this.#bytes -= found.bytes;
    if (found.owner && this.#owners.get(found.owner) === key) this.#owners.delete(found.owner);
  }
}

/** One cache per server process: 24 MB of rendered HTML is thousands of posts. */
export const bodyCache = new BodyCache(24 * 1024 * 1024);
