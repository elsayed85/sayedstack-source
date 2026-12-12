import {
  Anchor,
  Box,
  Button,
  CloseButton,
  Group,
  Menu,
  Select,
  Skeleton,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
} from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import { IconChevronDown, IconFileText, IconPlus, IconSearch, IconSearchOff } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { EmptyState, ErrorState, Page, PageHeader, Shortcut } from '@/shell';
import { useContentApi } from '../api/client';
import { prefetchPost, useAllPosts, useTerms } from '../api/hooks';
import {
  KIND_HINT,
  KIND_LABEL,
  KINDS,
  LANG_LABEL,
  LANGS,
  termName,
  type Kind,
  type Lang,
} from '../api/types';
import { Chips, KindLabel, LangBadge, StatusBadge, When } from '../ui';
import {
  countByStatus,
  filterPosts,
  filtersFromParams,
  filtersToParams,
  isFiltered,
  NO_FILTERS,
  type PostFilters,
  type StatusFilter,
} from './filters';
import classes from './PostsPage.module.css';

export function NewPostButton() {
  return (
    <Group gap={0} wrap="nowrap">
      <Button
        component={Link}
        to="/content/posts/new"
        leftSection={<IconPlus size={16} />}
        rightSection={<Shortcut keys="n" />}
        style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
      >
        New post
      </Button>
      <Menu>
        <Menu.Target>
          <Button
            px={8}
            aria-label="New post of another kind"
            style={{
              borderTopLeftRadius: 0,
              borderBottomLeftRadius: 0,
              borderLeft: '1px solid rgb(255 255 255 / 0.25)',
            }}
          >
            <IconChevronDown size={16} />
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          {KINDS.map((kind) => (
            <Menu.Item key={kind} component={Link} to={`/content/posts/new?kind=${kind}`}>
              <Text size="sm" fw={500}>
                {KIND_LABEL[kind]}
              </Text>
              <Text size="xs" c="dimmed">
                {KIND_HINT[kind]}
              </Text>
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>
    </Group>
  );
}

export function PostsPage() {
  const [params, setParams] = useSearchParams();
  const filters = filtersFromParams(params);
  const posts = useAllPosts();
  const topics = useTerms('topics');
  const navigate = useNavigate();
  const qc = useQueryClient();
  const api = useContentApi();
  const search = useRef<HTMLInputElement>(null);
  // The keyboard selection belongs to one filter state; changing filters starts over.
  const filterKey = params.toString();
  const [selection, setSelection] = useState({ key: filterKey, index: -1 });
  const cursor = selection.key === filterKey ? selection.index : -1;
  const setCursor = (next: (i: number) => number) => setSelection({ key: filterKey, index: next(cursor) });

  const topicNames = useMemo(
    () => new Map((topics.data ?? []).map((t) => [t.id, termName(t)])),
    [topics.data],
  );
  const rows = useMemo(() => filterPosts(posts.data ?? [], filters), [posts.data, filters]);
  const counts = countByStatus(posts.data ?? [], filters);
  const set = (next: Partial<PostFilters>) =>
    setParams(filtersToParams({ ...filters, ...next }), { replace: true });

  useHotkeys([
    ['n', () => navigate('/content/posts/new')],
    ['/', () => search.current?.focus(), { preventDefault: true }],
    ['j', () => setCursor((c) => Math.min(c + 1, rows.length - 1))],
    ['k', () => setCursor((c) => Math.max(c - 1, 0))],
    ['Enter', () => rows[cursor] && navigate(`/content/posts/${rows[cursor].id}`)],
  ]);

  const total = posts.data?.length ?? 0;

  return (
    <Page>
      <PageHeader
        title="Posts"
        description={posts.data ? `${total} ${total === 1 ? 'post' : 'posts'}` : ' '}
        actions={<NewPostButton />}
      />

      {posts.isError ? (
        <ErrorState error={posts.error} onRetry={() => void posts.refetch()} />
      ) : posts.data && total === 0 ? (
        <EmptyState
          icon={<IconFileText size={24} />}
          title="No posts yet"
          message="Write an article, a short note, a snippet, a talk or a link. Drafts stay private until you publish."
          action={
            <Button component={Link} to="/content/posts/new">
              Write your first post
            </Button>
          }
        />
      ) : (
        <Stack gap="sm">
          <Group justify="space-between" gap="sm" wrap="wrap">
            <Tabs
              value={filters.status}
              onChange={(v) => set({ status: (v ?? 'all') as StatusFilter })}
              variant="pills"
              radius="sm"
            >
              <Tabs.List>
                {(['all', 'draft', 'published'] as const).map((s) => (
                  <Tabs.Tab
                    key={s}
                    value={s}
                    rightSection={
                      <Text size="xs" c="dimmed" span>
                        {counts[s]}
                      </Text>
                    }
                  >
                    {s === 'all' ? 'All' : s === 'draft' ? 'Drafts' : 'Published'}
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            </Tabs>
            <Group gap="xs" wrap="wrap">
              <TextInput
                ref={search}
                aria-label="Search posts"
                placeholder="Search title or slug"
                leftSection={<IconSearch size={15} />}
                rightSection={
                  filters.q ? (
                    <CloseButton size="sm" aria-label="Clear search" onClick={() => set({ q: '' })} />
                  ) : (
                    <Shortcut keys="/" />
                  )
                }
                value={filters.q}
                onChange={(e) => set({ q: e.currentTarget.value })}
                onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
                w={220}
              />
              <Select
                aria-label="Kind"
                placeholder="Any kind"
                data={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
                value={filters.kind}
                onChange={(v) => set({ kind: (v as Kind | null) ?? null })}
                clearable
                w={130}
              />
              <Select
                aria-label="Language"
                placeholder="Any language"
                data={LANGS.map((l) => ({ value: l, label: LANG_LABEL[l] }))}
                value={filters.lang}
                onChange={(v) => set({ lang: (v as Lang | null) ?? null })}
                clearable
                w={140}
              />
              <Select
                aria-label="Topic"
                placeholder="Any topic"
                data={(topics.data ?? []).map((t) => ({ value: t.id, label: termName(t) }))}
                value={filters.topic}
                onChange={(v) => set({ topic: v })}
                clearable
                searchable
                w={160}
              />
            </Group>
          </Group>

          <Box className={classes.tableWrap}>
            <Table className={classes.table} stickyHeader>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Title</Table.Th>
                  <Table.Th w={90}>Kind</Table.Th>
                  <Table.Th w={120}>Status</Table.Th>
                  <Table.Th w={70}>Lang</Table.Th>
                  <Table.Th w={200} visibleFrom="md">
                    Topics
                  </Table.Th>
                  <Table.Th w={130}>Updated</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {!posts.data &&
                  Array.from({ length: 6 }, (_, i) => (
                    <Table.Tr key={i}>
                      {Array.from({ length: 6 }, (_, j) => (
                        <Table.Td key={j}>
                          <Skeleton h={14} w={j === 0 ? '70%' : '60%'} />
                        </Table.Td>
                      ))}
                    </Table.Tr>
                  ))}
                {rows.map((p, i) => (
                  <Table.Tr
                    key={p.id}
                    className={classes.row}
                    data-selected={i === cursor || undefined}
                    onMouseEnter={() => void prefetchPost(qc, api, p.id)}
                    onClick={(e) => {
                      if (!(e.target as HTMLElement).closest('a')) navigate(`/content/posts/${p.id}`);
                    }}
                  >
                    <Table.Td>
                      <Anchor
                        component={Link}
                        to={`/content/posts/${p.id}`}
                        fw={500}
                        c="var(--mantine-color-text)"
                        className={classes.title}
                      >
                        {p.title || 'Untitled'}
                      </Anchor>
                      <Text size="xs" c="dimmed" ff="monospace" truncate>
                        /{p.slug}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">
                        <KindLabel kind={p.kind} />
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <StatusBadge status={p.status} />
                    </Table.Td>
                    <Table.Td>
                      <LangBadge lang={p.lang} />
                    </Table.Td>
                    <Table.Td visibleFrom="md">
                      <Chips names={p.topic_ids.map((id) => topicNames.get(id) ?? '…')} />
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">
                        <When at={p.updated_at} />
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
            {posts.data && rows.length === 0 && (
              <EmptyState
                icon={<IconSearchOff size={24} />}
                title="No posts match these filters"
                action={
                  isFiltered(filters) && (
                    <Button variant="default" onClick={() => set(NO_FILTERS)}>
                      Clear filters
                    </Button>
                  )
                }
              />
            )}
          </Box>
        </Stack>
      )}
    </Page>
  );
}
