import { expect, it } from 'vitest';
import { parseFilters, toSearch } from './filters';

it('filters.ts round-trips every field', () => {
  const filters = {
    tab: 'questions',
    status: 'answered',
    about: 'post',
    postId: 'p1',
    topicId: 't1',
    q: 'agent boundary',
    sort: 'likes',
  } as const;
  expect(parseFilters(new URLSearchParams(toSearch(filters)), 'questions')).toEqual(filters);
});
