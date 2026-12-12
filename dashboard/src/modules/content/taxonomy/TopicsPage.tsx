/** `/content/topics`: what readers browse by. Click a row to edit; counts link to the posts. */
import { Anchor, Button, Card, Skeleton, Table, Text } from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import { IconPlus, IconTags } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, Page, PageHeader, Shortcut } from '@/shell';
import { useAllPosts, useTerms } from '../api/hooks';
import { termName, type Term } from '../api/types';
import { LangDots } from './LangDots';
import { TermDrawer } from './TermDrawer';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function TopicsPage() {
  const topics = useTerms('topics');
  const posts = useAllPosts();
  const [editing, setEditing] = useState<Term | 'new' | null>(null);
  useHotkeys([['n', () => setEditing('new')]]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of posts.data ?? []) for (const id of p.topic_ids) map.set(id, (map.get(id) ?? 0) + 1);
    return map;
  }, [posts.data]);

  const sorted = [...(topics.data ?? [])].sort((a, b) => termName(a).localeCompare(termName(b)));

  return (
    <Page width={1000}>
      <PageHeader
        title="Topics"
        description="What readers browse by. A post has one to three topics."
        actions={
          <Button
            leftSection={<IconPlus size={16} />}
            rightSection={<Shortcut keys="n" />}
            onClick={() => setEditing('new')}
          >
            New topic
          </Button>
        }
      />
      {topics.isPending ? (
        <Skeleton h={240} />
      ) : topics.isError ? (
        <ErrorState error={topics.error} onRetry={() => void topics.refetch()} />
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={<IconTags size={24} />}
          title="No topics yet"
          message="Topics group posts for readers, for example MCP or Agents."
          action={<Button onClick={() => setEditing('new')}>Create the first topic</Button>}
        />
      ) : (
        <Card withBorder padding={0}>
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Name</Table.Th>
                <Table.Th>Slug</Table.Th>
                <Table.Th>Languages</Table.Th>
                <Table.Th ta="right">Posts</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {sorted.map((t) => {
                const n = counts.get(t.id) ?? 0;
                return (
                  <Table.Tr
                    key={t.id}
                    tabIndex={0}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setEditing(t)}
                    onKeyDown={(e) => e.key === 'Enter' && setEditing(t)}
                  >
                    <Table.Td>
                      <Text fw={500}>{termName(t)}</Text>
                      {t.translations.en?.description && (
                        <Text size="xs" c="dimmed" lineClamp={1}>
                          {t.translations.en.description}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" ff="monospace" c="dimmed">
                        {t.slug}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <LangDots term={t} />
                    </Table.Td>
                    <Table.Td ta="right">
                      {n > 0 ? (
                        <Anchor
                          component={Link}
                          to={`/content/posts?topic=${t.id}`}
                          size="sm"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {plural(n, 'post')}
                        </Anchor>
                      ) : (
                        <Text size="sm" c="dimmed">
                          No posts
                        </Text>
                      )}
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Card>
      )}
      <TermDrawer kind="topics" term={editing} onClose={() => setEditing(null)} />
    </Page>
  );
}
