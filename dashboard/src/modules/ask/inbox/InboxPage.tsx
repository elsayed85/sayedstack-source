import { Badge, Button, Center, Group, Loader, Tabs, Title } from '@mantine/core';
import { IconInbox } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState } from '@/shell';
import { prefetchThread, useCounts, useInbox } from '../api/hooks';
import { useAskApi } from '../api/client';
import { FilterBar } from './FilterBar';
import { parseFilters, toSearch } from './filters';
import { ThreadList } from './ThreadList';
import { useInboxKeys } from './useInboxKeys';
import classes from './InboxPage.module.css';
import { ThreadView } from '../thread/ThreadView';

export function InboxPage() {
  const { tab = 'work', threadId } = useParams();
  const [search, setSearch] = useSearchParams();
  const filters = parseFilters(search, tab);
  const inbox = useInbox(filters);
  const counts = useCounts();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const api = useAskApi();
  const [selection, setSelection] = useState<string>();
  const threads = inbox.data?.pages.flatMap((p) => p.items) ?? [];
  const selected = threadId ?? (threads.some((t) => t.id === selection) ? selection : threads[0]?.id);
  const open = (id: string) => navigate(`/ask/inbox/${filters.tab}/${id}?${toSearch(filters)}`);
  const prefetch = (id: string) => prefetchThread(qc, api, id);
  useEffect(() => {
    if (selected) prefetchThread(qc, api, selected);
  }, [selected, qc, api]);
  const move = (delta: number) => {
    const index = Math.max(
      0,
      Math.min(threads.length - 1, threads.findIndex((t) => t.id === selected) + delta),
    );
    const next = threads[index];
    if (next) {
      if (threadId) open(next.id);
      else setSelection(next.id);
      prefetch(next.id);
    }
  };
  useInboxKeys({
    j: () => move(1),
    k: () => move(-1),
    Enter: () => selected && open(selected),
    '/': () => document.querySelector<HTMLInputElement>('[data-ask-search]')?.focus(),
    Escape: () => navigate(`/ask/inbox/${filters.tab}?${toSearch(filters)}`),
  });
  return (
    <div className={classes.inbox} data-thread-open={!!threadId}>
      <aside className={classes.list}>
        <Group p="md" justify="space-between">
          <Title order={1} size="h3">
            Ask inbox
          </Title>
          <Badge variant="light">
            {(counts.data?.work ?? 0) + (counts.data?.conversations ?? 0) + (counts.data?.questions ?? 0)}{' '}
            waiting
          </Badge>
        </Group>
        <Tabs value={filters.tab} onChange={(value) => value && navigate(`/ask/inbox/${value}`)}>
          <Tabs.List grow>
            {(['work', 'conversations', 'questions'] as const).map((value) => (
              <Tabs.Tab value={value} key={value}>
                {value.charAt(0).toUpperCase() + value.slice(1)} {counts.data?.[value] ?? 0}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs>
        <FilterBar key={filters.tab} filters={filters} change={(f) => setSearch(toSearch(f))} />
        <div className={classes.scroll}>
          {inbox.isPending ? (
            <Center p="xl">
              <Loader size="sm" />
            </Center>
          ) : inbox.isError ? (
            <ErrorState error={inbox.error} onRetry={() => void inbox.refetch()} />
          ) : threads.length === 0 ? (
            <EmptyState
              icon={<IconInbox />}
              title="Nothing waiting here"
              message="New threads will appear here. You can also change the filters to revisit older conversations."
            />
          ) : (
            <ThreadList threads={threads} selected={selected} open={open} prefetch={prefetch} />
          )}
          {inbox.hasNextPage && (
            <Button
              m="sm"
              variant="subtle"
              loading={inbox.isFetchingNextPage}
              onClick={() => void inbox.fetchNextPage()}
            >
              Load more
            </Button>
          )}
        </div>
      </aside>
      <section className={classes.detail} aria-label="Open thread">
        {threadId ? (
          <ThreadView
            key={threadId}
            id={threadId}
            restore={() => open(threadId)}
            back={() => navigate(`/ask/inbox/${filters.tab}?${toSearch(filters)}`)}
            next={() => {
              const index = threads.findIndex((t) => t.id === threadId);
              const id = threads[index + 1]?.id ?? threads[index - 1]?.id;
              if (id) open(id);
              else navigate(`/ask/inbox/${filters.tab}?${toSearch(filters)}`);
            }}
          />
        ) : (
          <EmptyState
            icon={<IconInbox />}
            title="A little room to focus"
            message="Choose a thread to read and reply. Use J and K to move, then Enter to open."
          />
        )}
      </section>
    </div>
  );
}
