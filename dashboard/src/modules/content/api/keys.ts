import type { TermKind } from './types';

export const keys = {
  all: ['content'] as const,
  posts: () => ['content', 'posts'] as const,
  post: (id: string) => ['content', 'post', id] as const,
  terms: (kind: TermKind) => ['content', kind] as const,
  media: () => ['content', 'media'] as const,
};
