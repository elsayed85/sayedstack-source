import { NativeSelect, SimpleGrid, Stack, TextInput } from '@mantine/core';
import { useDebouncedCallback } from '@mantine/hooks';
import { useState } from 'react';
import { useTopics } from '../api/hooks';
import type { InboxFilters } from './filters';
export function FilterBar({ filters, change }: { filters: InboxFilters; change: (f: InboxFilters) => void }) {
  const [search, setSearch] = useState(filters.q ?? '');
  const topics = useTopics();
  const sendSearch = useDebouncedCallback((q: string) => change({ ...filters, q: q || undefined }), 250);
  return (
    <Stack p="sm" gap="xs">
      <TextInput
        data-ask-search
        label="Search threads"
        placeholder="Search questions and messages…"
        value={search}
        maxLength={200}
        onChange={(e) => {
          setSearch(e.target.value);
          sendSearch(e.target.value);
        }}
      />
      <SimpleGrid cols={2} spacing="xs">
        <NativeSelect
          label="Status"
          value={filters.status ?? 'all'}
          onChange={(e) =>
            change({
              ...filters,
              status: e.target.value === 'all' ? undefined : (e.target.value as InboxFilters['status']),
            })
          }
          data={[
            'waiting',
            'pending',
            'open',
            'answered',
            'declined',
            'awaiting_owner',
            'awaiting_asker',
            'closed',
            'all',
          ].map((value) => ({ value, label: value.replaceAll('_', ' ') }))}
        />
        <NativeSelect
          label="About"
          value={filters.about ?? ''}
          onChange={(e) =>
            change({ ...filters, about: (e.target.value as InboxFilters['about']) || undefined })
          }
          data={[
            { value: '', label: 'All threads' },
            { value: 'post', label: 'About a post' },
            { value: 'general', label: 'General' },
          ]}
        />
        <NativeSelect
          label="Sort"
          value={filters.sort}
          onChange={(e) => change({ ...filters, sort: e.target.value as InboxFilters['sort'] })}
          data={[
            { value: 'activity', label: 'Latest activity' },
            { value: 'age', label: 'Oldest first' },
            { value: 'likes', label: 'Most liked' },
          ]}
        />
        <NativeSelect
          label="Topic"
          value={filters.topicId ?? ''}
          onChange={(e) => change({ ...filters, topicId: e.target.value || undefined })}
          data={[
            { value: '', label: 'All topics' },
            ...(topics.data ?? []).map((t) => ({ value: t.id, label: t.translations.en?.name ?? t.slug })),
          ]}
        />
      </SimpleGrid>
      <TextInput
        label="Post ID"
        value={filters.postId ?? ''}
        placeholder="Filter by a Content post UUID"
        onChange={(e) => change({ ...filters, postId: e.target.value || undefined })}
      />
    </Stack>
  );
}
