/**
 * Content's data for the dashboard. Lists are small (one author), so every post summary is loaded once and
 * filtered in the browser: search and filters answer instantly. Mutations write the server's answer into the
 * cache, so nothing flashes or refetches after a save.
 */
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useMemo } from 'react';
import { unwrap } from '@/shell';
import { useContentApi, type ContentApi } from './client';
import { keys } from './keys';
import type {
  AdminPost,
  Lang,
  Media,
  PostIn,
  PostReplaceIn,
  PostSummary,
  PreviewIn,
  Term,
  TermIn,
  TermKind,
} from './types';

export async function fetchAllPosts(api: ContentApi): Promise<PostSummary[]> {
  const all: PostSummary[] = [];
  let cursor: string | undefined;
  do {
    const page = await unwrap(
      api.GET('/content/v1/admin/posts', { params: { query: { limit: 100, cursor } } }),
    );
    all.push(...page.items);
    cursor = page.next_cursor ?? undefined;
  } while (cursor);
  return all;
}

export function useAllPosts() {
  const api = useContentApi();
  return useQuery({ queryKey: keys.posts(), queryFn: () => fetchAllPosts(api) });
}

export function usePost(id: string | undefined) {
  const api = useContentApi();
  return useQuery({
    queryKey: keys.post(id ?? 'none'),
    queryFn: () =>
      unwrap(api.GET('/content/v1/admin/posts/{post_id}', { params: { path: { post_id: id ?? '' } } })),
    enabled: !!id,
    // An open editor owns the post; refetching under it would fight the form.
    refetchOnWindowFocus: false,
  });
}

export function prefetchPost(qc: QueryClient, api: ContentApi, id: string) {
  return qc.prefetchQuery({
    queryKey: keys.post(id),
    queryFn: () =>
      unwrap(api.GET('/content/v1/admin/posts/{post_id}', { params: { path: { post_id: id } } })),
    staleTime: 30_000,
  });
}

/** Puts a post the server returned into both caches. */
export function rememberPost(qc: QueryClient, post: AdminPost) {
  qc.setQueryData(keys.post(post.id), post);
  qc.setQueryData<PostSummary[]>(keys.posts(), (list) =>
    list ? [post, ...list.filter((p) => p.id !== post.id)] : list,
  );
}

export function rememberSummaries(qc: QueryClient, items: PostSummary[]) {
  const byId = new Map(items.map((p) => [p.id, p]));
  qc.setQueryData<PostSummary[]>(keys.posts(), (list) => list?.map((p) => ({ ...p, ...byId.get(p.id) })));
  for (const item of items) {
    qc.setQueryData<AdminPost>(keys.post(item.id), (post) => (post ? { ...post, ...item } : post));
  }
}

export function usePostMutations() {
  const api = useContentApi();
  const qc = useQueryClient();
  const path = (id: string) => ({ params: { path: { post_id: id } } });
  return {
    create: (body: PostIn) =>
      unwrap(api.POST('/content/v1/admin/posts', { body })).then((p) => (rememberPost(qc, p), p)),
    save: (id: string, body: PostReplaceIn) =>
      unwrap(api.PUT('/content/v1/admin/posts/{post_id}', { ...path(id), body })).then(
        (p) => (rememberPost(qc, p), p),
      ),
    publish: (id: string) =>
      unwrap(api.POST('/content/v1/admin/posts/{post_id}/publish', { ...path(id), body: {} })).then(
        (p) => (rememberPost(qc, p), p),
      ),
    unpublish: (id: string) =>
      unwrap(api.POST('/content/v1/admin/posts/{post_id}/unpublish', path(id))).then(
        (p) => (rememberPost(qc, p), p),
      ),
    remove: async (id: string) => {
      await unwrap(api.DELETE('/content/v1/admin/posts/{post_id}', path(id)));
      qc.removeQueries({ queryKey: keys.post(id) });
      qc.setQueryData<PostSummary[]>(keys.posts(), (list) => list?.filter((p) => p.id !== id));
    },
  };
}

/** Draft previews the site renders (ADR 0018). Not cached: each call stores what is being written now. */
export function usePreviewApi() {
  const api = useContentApi();
  return useMemo(
    () => ({
      create: (body: PreviewIn) => unwrap(api.POST('/content/v1/admin/previews', { body })),
      replace: (id: string, body: PreviewIn) =>
        unwrap(
          api.PUT('/content/v1/admin/previews/{preview_id}', { params: { path: { preview_id: id } }, body }),
        ),
    }),
    [api],
  );
}

export function useTerms(kind: TermKind) {
  const api = useContentApi();
  return useQuery({
    queryKey: keys.terms(kind),
    queryFn: () =>
      kind === 'topics'
        ? unwrap(api.GET('/content/v1/admin/topics'))
        : unwrap(api.GET('/content/v1/admin/series')),
  });
}

export function useTermMutations(kind: TermKind) {
  const api = useContentApi();
  const qc = useQueryClient();
  const put = (term: Term) =>
    qc.setQueryData<Term[]>(keys.terms(kind), (list) =>
      list ? [...list.filter((t) => t.id !== term.id), term] : [term],
    );
  return {
    create: async (body: TermIn) => {
      const term =
        kind === 'topics'
          ? await unwrap(api.POST('/content/v1/admin/topics', { body }))
          : await unwrap(api.POST('/content/v1/admin/series', { body }));
      put(term);
      return term;
    },
    update: async (id: string, body: TermIn) => {
      const params = { path: { term_id: id } };
      const term =
        kind === 'topics'
          ? await unwrap(api.PUT('/content/v1/admin/topics/{term_id}', { params, body }))
          : await unwrap(api.PUT('/content/v1/admin/series/{term_id}', { params, body }));
      put(term);
      return term;
    },
    remove: async (id: string) => {
      const params = { path: { term_id: id } };
      if (kind === 'topics') await unwrap(api.DELETE('/content/v1/admin/topics/{term_id}', { params }));
      else await unwrap(api.DELETE('/content/v1/admin/series/{term_id}', { params }));
      qc.setQueryData<Term[]>(keys.terms(kind), (list) => list?.filter((t) => t.id !== id));
    },
  };
}

export function useReorderSeries() {
  const api = useContentApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ seriesId, lang, postIds }: { seriesId: string; lang: Lang; postIds: string[] }) =>
      unwrap(
        api.PUT('/content/v1/admin/series/{term_id}/order', {
          params: { path: { term_id: seriesId } },
          body: { lang, post_ids: postIds },
        }),
      ),
    onSuccess: (items) => rememberSummaries(qc, items),
  });
}

export function useMediaPages() {
  const api = useContentApi();
  return useInfiniteQuery({
    queryKey: keys.media(),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(api.GET('/content/v1/admin/media', { params: { query: { limit: 48, cursor: pageParam } } })),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
}

export function useUploadMutation() {
  const api = useContentApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) =>
      unwrap(
        api.POST('/content/v1/admin/media', {
          body: { file: file as unknown as string },
          bodySerializer: () => {
            const form = new FormData();
            form.append('file', file);
            return form;
          },
        }),
      ) as Promise<Media>,
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.media() }),
  });
}
