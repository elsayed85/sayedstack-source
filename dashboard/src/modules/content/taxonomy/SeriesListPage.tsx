/** `/content/series`: ordered collections of posts, e.g. "MCP from scratch". Open one to order its parts. */
import { Badge, Button, Card, Group, SimpleGrid, Skeleton, Stack, Text, UnstyledButton } from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import { IconPlus, IconStack2 } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { EmptyState, ErrorState, Page, PageHeader, Shortcut } from '@/shell';
import { useAllPosts, useTerms } from '../api/hooks';
import { LANGS, termName, type Lang, type Term } from '../api/types';
import classes from './Taxonomy.module.css';
import { TermDrawer } from './TermDrawer';

export function SeriesListPage() {
  const series = useTerms('series');
  const posts = useAllPosts();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<Term | 'new' | null>(null);
  useHotkeys([['n', () => setEditing('new')]]);

  const parts = useMemo(() => {
    const map = new Map<string, Record<Lang, { all: number; published: number }>>();
    for (const p of posts.data ?? []) {
      if (!p.series) continue;
      const entry = map.get(p.series.series_id) ?? {
        en: { all: 0, published: 0 },
        de: { all: 0, published: 0 },
        ar: { all: 0, published: 0 },
      };
      entry[p.lang].all += 1;
      if (p.status === 'published') entry[p.lang].published += 1;
      map.set(p.series.series_id, entry);
    }
    return map;
  }, [posts.data]);

  const sorted = [...(series.data ?? [])].sort((a, b) => termName(a).localeCompare(termName(b)));

  return (
    <Page width={1000}>
      <PageHeader
        title="Series"
        description="Collections of posts meant to be read in order. Each language keeps its own order."
        actions={
          <Button
            leftSection={<IconPlus size={16} />}
            rightSection={<Shortcut keys="n" />}
            onClick={() => setEditing('new')}
          >
            New series
          </Button>
        }
      />
      {series.isPending ? (
        <Skeleton h={240} />
      ) : series.isError ? (
        <ErrorState error={series.error} onRetry={() => void series.refetch()} />
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={<IconStack2 size={24} />}
          title="No series yet"
          message="A series collects posts on one subject in reading order, for example a series on MCP."
          action={<Button onClick={() => setEditing('new')}>Create the first series</Button>}
        />
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          {sorted.map((s) => {
            const counts = parts.get(s.id);
            return (
              <UnstyledButton
                key={s.id}
                onClick={() => navigate(`/content/series/${s.id}`)}
                className={classes.seriesCard}
              >
                <Card withBorder h="100%">
                  <Stack gap={6}>
                    <Text fw={600}>{termName(s)}</Text>
                    {s.translations.en?.description && (
                      <Text size="sm" c="dimmed" lineClamp={2}>
                        {s.translations.en.description}
                      </Text>
                    )}
                    <Group gap={6} mt={4}>
                      {LANGS.filter((l) => counts?.[l].all).map((l) => (
                        <Badge key={l} variant="light" color="gray">
                          {l.toUpperCase()} · {counts?.[l].all} {counts?.[l].all === 1 ? 'part' : 'parts'}
                          {counts && counts[l].published < counts[l].all
                            ? `, ${counts[l].all - counts[l].published} draft`
                            : ''}
                        </Badge>
                      ))}
                      {!counts && (
                        <Text size="xs" c="dimmed">
                          No parts yet
                        </Text>
                      )}
                    </Group>
                  </Stack>
                </Card>
              </UnstyledButton>
            );
          })}
        </SimpleGrid>
      )}
      <TermDrawer
        kind="series"
        term={editing}
        onClose={() => setEditing(null)}
        onSaved={(s) => editing === 'new' && navigate(`/content/series/${s.id}`)}
      />
    </Page>
  );
}
