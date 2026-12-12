import { describe, expect, it } from 'vitest';
import type { PostSummary } from '../api/types';
import { countByStatus, filterPosts, filtersFromParams, filtersToParams } from './filters';

const post = (over: Partial<PostSummary>): PostSummary => ({
  id: over.slug ?? 'x',
  kind: 'article',
  lang: 'en',
  slug: 'x',
  title: 'X',
  status: 'draft',
  revision: 1,
  topic_ids: [],
  tags: [],
  published_at: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  translation_key: null,
  series: null,
  ...over,
});

const posts = [
  post({
    slug: 'mcp-intro',
    title: 'Intro to MCP',
    status: 'published',
    topic_ids: ['t1'],
    updated_at: '2026-12-03T00:00:00Z',
  }),
  post({ slug: 'til-uv', title: 'TIL: uv run', kind: 'note', updated_at: '2026-12-05T00:00:00Z' }),
  post({ slug: 'agenten', title: 'Agenten bauen', lang: 'de', updated_at: '2026-12-04T00:00:00Z' }),
];

const none = { q: '', status: 'all', kind: null, lang: null, topic: null } as const;

describe('filterPosts', () => {
  it('lists the most recently changed first', () => {
    expect(filterPosts(posts, none).map((p) => p.slug)).toEqual(['til-uv', 'agenten', 'mcp-intro']);
  });

  it('searches title and slug, ignoring case', () => {
    expect(filterPosts(posts, { ...none, q: 'mcp' }).map((p) => p.slug)).toEqual(['mcp-intro']);
    expect(filterPosts(posts, { ...none, q: 'TIL-UV' }).map((p) => p.slug)).toEqual(['til-uv']);
  });

  it('filters by status, kind, language and topic', () => {
    expect(filterPosts(posts, { ...none, status: 'published' }).map((p) => p.slug)).toEqual(['mcp-intro']);
    expect(filterPosts(posts, { ...none, kind: 'note' }).map((p) => p.slug)).toEqual(['til-uv']);
    expect(filterPosts(posts, { ...none, lang: 'de' }).map((p) => p.slug)).toEqual(['agenten']);
    expect(filterPosts(posts, { ...none, topic: 't1' }).map((p) => p.slug)).toEqual(['mcp-intro']);
  });
});

describe('countByStatus', () => {
  it('counts per status under the other filters', () => {
    expect(countByStatus(posts, { ...none, lang: 'en' })).toEqual({ all: 2, draft: 1, published: 1 });
  });
});

describe('filters in the URL', () => {
  it('round-trips and leaves defaults out', () => {
    const f = { q: 'mcp', status: 'draft', kind: 'note', lang: null, topic: 't1' } as const;
    const params = filtersToParams(f);
    expect(params.toString()).toBe('q=mcp&status=draft&kind=note&topic=t1');
    expect(filtersFromParams(params)).toEqual(f);
  });

  it('ignores values it does not know', () => {
    expect(filtersFromParams(new URLSearchParams('status=nope&kind=poem&lang=fr'))).toEqual(none);
  });
});
