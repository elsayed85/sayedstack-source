/**
 * `/content/posts/:id`, where `id` may be `new` (`?kind=`, or `?from=<post>&lang=` for a translation).
 * A new post becomes a real one on its first autosave; the address changes then, but the editor stays mounted
 * so the cursor, undo history and focus survive.
 */
import { Center, Loader } from '@mantine/core';
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { clearStash, ErrorState, readStash } from '@/shell';
import { useAllPosts, usePost } from '../api/hooks';
import { KINDS, LANGS, type AdminPost, type Kind, type Lang } from '../api/types';
import { Editor } from './Editor';
import { emptyForm, fromPost, type PostForm } from './form';
import { translationDraft } from './translate';

function Loading() {
  return (
    <Center h={300}>
      <Loader aria-label="Loading the post" />
    </Center>
  );
}

/** Reads stashed edits once and clears them after mount (StrictMode renders initializers twice). */
function useStash(key: string) {
  const [stash] = useState(() => readStash<Partial<PostForm>>(key));
  useEffect(() => clearStash(key), [key]);
  return stash;
}

function ExistingPost({ id }: { id: string }) {
  const query = usePost(id);
  const stash = useStash(`post:${id}`);
  // A failed background refetch keeps the cached post; only a first load that failed shows the error.
  if (query.data === undefined)
    return query.isError ? (
      <ErrorState error={query.error} onRetry={() => void query.refetch()} />
    ) : (
      <Loading />
    );
  return (
    <Editor
      post={query.data}
      initial={{ ...fromPost(query.data), ...stash }}
      stashKey={`post:${id}`}
      restored={stash !== null}
      onCreated={() => undefined}
    />
  );
}

function NewPost({
  kind,
  stashKey,
  onCreated,
}: {
  kind: Kind;
  stashKey: string;
  onCreated: (post: AdminPost) => void;
}) {
  const stash = useStash(stashKey);
  return (
    <Editor
      post={null}
      initial={{ ...emptyForm(kind, 'en'), ...stash }}
      stashKey={stashKey}
      restored={stash !== null}
      onCreated={onCreated}
    />
  );
}

/** A new part of a series: in the series' language, numbered after its last part. */
function NewPart({
  seriesId,
  lang,
  stashKey,
  onCreated,
}: {
  seriesId: string;
  lang: Lang;
  stashKey: string;
  onCreated: (post: AdminPost) => void;
}) {
  const posts = useAllPosts();
  const stash = useStash(stashKey);
  if (posts.data === undefined)
    return posts.isError ? (
      <ErrorState error={posts.error} onRetry={() => void posts.refetch()} />
    ) : (
      <Loading />
    );
  const last = Math.max(
    0,
    ...posts.data
      .filter((p) => p.lang === lang && p.series?.series_id === seriesId)
      .map((p) => p.series?.position ?? 0),
  );
  return (
    <Editor
      post={null}
      initial={{
        ...emptyForm('article', lang),
        series: { series_id: seriesId, position: last + 1 },
        ...stash,
      }}
      stashKey={stashKey}
      restored={stash !== null}
      onCreated={onCreated}
    />
  );
}

function Translation({
  from,
  lang,
  stashKey,
  onCreated,
}: {
  from: string;
  lang: Lang;
  stashKey: string;
  onCreated: (post: AdminPost) => void;
}) {
  const source = usePost(from);
  const posts = useAllPosts();
  const stash = useStash(stashKey);
  if (source.data === undefined)
    return source.isError ? (
      <ErrorState error={source.error} onRetry={() => void source.refetch()} />
    ) : (
      <Loading />
    );
  if (posts.data === undefined)
    return posts.isError ? (
      <ErrorState error={posts.error} onRetry={() => void posts.refetch()} />
    ) : (
      <Loading />
    );
  return (
    <Editor
      post={null}
      initial={{ ...translationDraft(source.data, lang, posts.data), ...stash }}
      stashKey={stashKey}
      restored={stash !== null}
      source={source.data}
      onCreated={onCreated}
    />
  );
}

/** What the editor was opened for. It doesn't change when the address moves to a post we just created. */
type Target =
  | { kind: 'existing'; id: string }
  | { kind: 'new'; post: Kind }
  | { kind: 'translation'; from: string; lang: Lang }
  | { kind: 'part'; series: string; lang: Lang };

/** Where unsaved edits of a not-yet-created post are kept over a sign-in, one place per kind of new post. */
function newStashKey(target: Target): string {
  if (target.kind === 'translation') return `post:new:from:${target.from}:${target.lang}`;
  if (target.kind === 'part') return `post:new:series:${target.series}:${target.lang}`;
  return 'post:new';
}

function targetOf(id: string, params: URLSearchParams): Target {
  if (id !== 'new') return { kind: 'existing', id };
  const from = params.get('from');
  const lang = params.get('lang') as Lang | null;
  const validLang = lang && LANGS.includes(lang) ? lang : null;
  if (from && validLang) return { kind: 'translation', from, lang: validLang };
  const series = params.get('series');
  if (series) return { kind: 'part', series, lang: validLang ?? 'en' };
  const kind = params.get('kind') as Kind | null;
  return { kind: 'new', post: kind && KINDS.includes(kind) ? kind : 'article' };
}

export function EditorPage() {
  const { id = 'new' } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const address = `${id}${location.search}`;
  // `key` names the mounted editor. When the editor creates its post, it records the post's address and the
  // router key of the page it was on: until the router shows the new address, that page is still this editor.
  // Any other navigation, even to the same "new" address again, opens a fresh editor.
  const [opened, setOpened] = useState({
    address,
    key: location.key,
    before: null as string | null,
    target: targetOf(id, params),
  });

  if (opened.address !== address && location.key !== opened.before) {
    setOpened({ address, key: location.key, before: null, target: targetOf(id, params) });
  }

  const onCreated = useCallback(
    (post: AdminPost) => {
      setOpened((o) => ({ ...o, address: post.id, before: location.key }));
      navigate(`/content/posts/${post.id}`, { replace: true, state: { unguarded: true } });
    },
    [navigate, location.key],
  );

  const { target, key } = opened;
  const stashKey = newStashKey(target);
  if (target.kind === 'existing') return <ExistingPost key={key} id={target.id} />;
  if (target.kind === 'translation')
    return (
      <Translation
        key={key}
        from={target.from}
        lang={target.lang}
        stashKey={stashKey}
        onCreated={onCreated}
      />
    );
  if (target.kind === 'part')
    return (
      <NewPart
        key={key}
        seriesId={target.series}
        lang={target.lang}
        stashKey={stashKey}
        onCreated={onCreated}
      />
    );
  return <NewPost key={key} kind={target.post} stashKey={stashKey} onCreated={onCreated} />;
}
