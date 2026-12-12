/**
 * `/content/series/:id`: a series' parts in reading order, one language at a time. Drag a part, or focus it
 * and press Alt+↑/↓; the new order is saved at once (ADR 0017) and put back if Content refuses it.
 */
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ActionIcon, Anchor, Button, Group, Kbd, SegmentedControl, Skeleton, Text } from '@mantine/core';
import { IconArrowLeft, IconGripVertical, IconPencil, IconPlus, IconStack2 } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { EmptyState, ErrorState, notifyProblem, Page, PageHeader } from '@/shell';
import { useAllPosts, useReorderSeries, useTerms } from '../api/hooks';
import { KIND_LABEL, LANG_LABEL, LANGS, termName, type Lang, type PostSummary } from '../api/types';
import { StatusBadge } from '../ui';
import classes from './Taxonomy.module.css';
import { TermDrawer } from './TermDrawer';

function Part({
  post,
  position,
  onMove,
}: {
  post: PostSummary;
  position: number;
  onMove: (by: -1 | 1) => void;
}) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: post.id,
  });
  return (
    <li
      ref={setNodeRef}
      className={classes.part}
      tabIndex={0}
      aria-label={`Part ${position}: ${post.title || 'Untitled'}`}
      data-dragging={isDragging || undefined}
      style={{ transform: CSS.Transform.toString(transform), transition: transition }}
      onKeyDown={(e) => {
        if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        onMove(e.key === 'ArrowUp' ? -1 : 1);
      }}
    >
      <ActionIcon
        variant="subtle"
        color="gray"
        className={classes.handle}
        aria-label={`Drag part ${position}`}
        {...attributes}
        {...listeners}
      >
        <IconGripVertical size={16} />
      </ActionIcon>
      <span className={classes.position} aria-hidden>
        {position}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Anchor
          component={Link}
          to={`/content/posts/${post.id}`}
          fw={500}
          c="var(--mantine-color-text)"
          lineClamp={1}
        >
          {post.title || 'Untitled'}
        </Anchor>
        <Text size="xs" c="dimmed">
          {KIND_LABEL[post.kind]} · {post.slug}
        </Text>
      </div>
      <StatusBadge status={post.status} />
    </li>
  );
}

export function SeriesPage() {
  const { id = '' } = useParams();
  const series = useTerms('series');
  const posts = useAllPosts();
  const reorder = useReorderSeries();
  const [editing, setEditing] = useState(false);
  const [chosenLang, setLang] = useState<Lang | null>(null);
  const [override, setOverride] = useState<{ lang: Lang; ids: string[] } | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const term = series.data?.find((s) => s.id === id);
  const byLang = useMemo(() => {
    const map: Record<Lang, PostSummary[]> = { en: [], de: [], ar: [] };
    for (const p of posts.data ?? []) if (p.series?.series_id === id) map[p.lang].push(p);
    for (const l of LANGS) map[l].sort((a, b) => (a.series?.position ?? 0) - (b.series?.position ?? 0));
    return map;
  }, [posts.data, id]);

  const lang: Lang = chosenLang ?? LANGS.find((l) => byLang[l].length > 0) ?? 'en';
  const saved = byLang[lang];
  const parts =
    override?.lang === lang
      ? override.ids.map((pid) => saved.find((p) => p.id === pid)).filter((p): p is PostSummary => Boolean(p))
      : saved;

  const commit = (ids: string[]) => {
    setOverride({ lang, ids });
    reorder.mutate(
      { seriesId: id, lang, postIds: ids },
      {
        onSuccess: () => setOverride(null),
        onError: (e) => {
          setOverride(null);
          notifyProblem(e, "Couldn't save the order");
        },
      },
    );
  };

  const move = (index: number, by: -1 | 1) => {
    const to = index + by;
    if (to < 0 || to >= parts.length) return;
    commit(arrayMove(parts, index, to).map((p) => p.id));
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = parts.findIndex((p) => p.id === active.id);
    const to = parts.findIndex((p) => p.id === over.id);
    if (from >= 0 && to >= 0) commit(arrayMove(parts, from, to).map((p) => p.id));
  };

  if (series.isPending || posts.isPending)
    return (
      <Page width={860}>
        <Skeleton h={40} mb="md" />
        <Skeleton h={240} />
      </Page>
    );
  if (series.isError) return <ErrorState error={series.error} onRetry={() => void series.refetch()} />;
  if (posts.isError) return <ErrorState error={posts.error} onRetry={() => void posts.refetch()} />;
  if (!term)
    return (
      <EmptyState
        icon={<IconStack2 size={24} />}
        title="This series doesn't exist"
        message="It may have been deleted."
        action={
          <Button component={Link} to="/content/series">
            All series
          </Button>
        }
      />
    );

  const newPart = `/content/posts/new?series=${id}&lang=${lang}`;

  return (
    <Page width={860}>
      <Anchor component={Link} to="/content/series" size="sm" c="dimmed">
        <Group gap={4}>
          <IconArrowLeft size={14} /> All series
        </Group>
      </Anchor>
      <PageHeader
        title={termName(term)}
        description={term.translations.en?.description || 'Posts in reading order.'}
        actions={
          <>
            <Button variant="default" leftSection={<IconPencil size={16} />} onClick={() => setEditing(true)}>
              Edit series
            </Button>
            <Button component={Link} to={newPart} leftSection={<IconPlus size={16} />}>
              New part
            </Button>
          </>
        }
      />
      <Group justify="space-between" mb="sm" wrap="wrap">
        <SegmentedControl
          value={lang}
          onChange={(l) => setLang(l as Lang)}
          data={LANGS.map((l) => ({ value: l, label: `${LANG_LABEL[l]} · ${byLang[l].length}` }))}
          aria-label="Language"
        />
        {parts.length > 1 && (
          <Text size="xs" c="dimmed">
            Drag to reorder, or focus a part and press <Kbd size="xs">Alt</Kbd> + <Kbd size="xs">↑</Kbd>/
            <Kbd size="xs">↓</Kbd>
          </Text>
        )}
      </Group>
      {parts.length === 0 ? (
        <EmptyState
          icon={<IconStack2 size={24} />}
          title={`No ${LANG_LABEL[lang]} parts yet`}
          message="Start a new part here, or add an existing post from its editor: Post tab, Series."
          action={
            <Button component={Link} to={newPart}>
              New part
            </Button>
          }
        />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={parts.map((p) => p.id)} strategy={verticalListSortingStrategy}>
            <ol className={classes.parts}>
              {parts.map((p, i) => (
                <Part key={p.id} post={p} position={i + 1} onMove={(by) => move(i, by)} />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
      <TermDrawer kind="series" term={editing ? term : null} onClose={() => setEditing(false)} />
    </Page>
  );
}
