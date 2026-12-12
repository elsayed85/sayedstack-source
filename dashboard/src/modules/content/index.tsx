/** The content module (ADR 0016): posts, topics, series and media, backed by the Content service. */
import { IconFileText, IconPhoto, IconPlus, IconStack2, IconTags } from '@tabler/icons-react';
import { Center, Loader } from '@mantine/core';
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import type { Command, DashboardModule } from '@/shell';
import { keys } from './api/keys';
import { KIND_HINT, KIND_LABEL, KINDS, type PostSummary } from './api/types';
import { MediaPage } from './media/MediaPage';
import { PostsPage } from './posts/PostsPage';
import { SeriesListPage } from './taxonomy/SeriesListPage';
import { SeriesPage } from './taxonomy/SeriesPage';
import { TopicsPage } from './taxonomy/TopicsPage';

// The editor (CodeMirror, the MDX parser) is most of the bundle: it loads on its own, and the posts list fetches
// it in the background so opening a post doesn't wait.
const loadEditor = () => import('./editor/EditorPage');
const EditorPage = lazy(() => loadEditor().then((m) => ({ default: m.EditorPage })));

function Lazy({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <Center h={300}>
          <Loader aria-label="Loading" />
        </Center>
      }
    >
      {children}
    </Suspense>
  );
}

function PostsRoute() {
  useEffect(() => {
    const timer = setTimeout(() => void loadEditor(), 300);
    return () => clearTimeout(timer);
  }, []);
  return <PostsPage />;
}

function searchPosts(query: string, posts: PostSummary[]): Command[] {
  const q = query.toLowerCase();
  return posts
    .filter((p) => p.title.toLowerCase().includes(q) || p.slug.includes(q))
    .slice(0, 8)
    .map((p) => ({
      id: `post:${p.id}`,
      label: p.title || 'Untitled',
      description: `${KIND_LABEL[p.kind]} · ${p.lang.toUpperCase()} · ${p.status === 'published' ? 'Published' : 'Draft'}`,
      group: 'Posts',
      icon: <IconFileText size={16} />,
      run: (ctx) => ctx.navigate(`/content/posts/${p.id}`),
    }));
}

export const contentModule: DashboardModule = {
  id: 'content',
  label: 'Content',
  scopes: ['content:admin'],
  basePath: '/content',
  home: '/content/posts',
  routes: [
    { index: true, element: <PostsRoute /> },
    { path: 'posts', element: <PostsRoute /> },
    {
      path: 'posts/:id',
      element: (
        <Lazy>
          <EditorPage />
        </Lazy>
      ),
    },
    { path: 'media', element: <MediaPage /> },
    { path: 'topics', element: <TopicsPage /> },
    { path: 'series', element: <SeriesListPage /> },
    { path: 'series/:id', element: <SeriesPage /> },
  ],
  nav: [
    { label: 'Posts', path: '/content/posts', icon: IconFileText },
    { label: 'Topics', path: '/content/topics', icon: IconTags },
    { label: 'Series', path: '/content/series', icon: IconStack2 },
    { label: 'Media', path: '/content/media', icon: IconPhoto },
  ],
  commands: () =>
    KINDS.map((kind) => ({
      id: `new:${kind}`,
      label: `New ${KIND_LABEL[kind].toLowerCase()}`,
      description: KIND_HINT[kind],
      group: 'Create',
      icon: <IconPlus size={16} />,
      keywords: ['write', 'create', 'post'],
      run: (ctx) => ctx.navigate(`/content/posts/new?kind=${kind}`),
    })),
  search: (query, ctx) => searchPosts(query, ctx.queryClient.getQueryData<PostSummary[]>(keys.posts()) ?? []),
  shortcuts: [
    { keys: 'n', label: 'New post', group: 'Posts list' },
    { keys: '/', label: 'Search posts', group: 'Posts list' },
    { keys: 'j k', label: 'Move down / up', group: 'Posts list' },
    { keys: 'enter', label: 'Open the selected post', group: 'Posts list' },
  ],
};
