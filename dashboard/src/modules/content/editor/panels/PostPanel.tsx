import {
  ActionIcon,
  Anchor,
  Group,
  NumberInput,
  SegmentedControl,
  Select,
  Stack,
  TagsInput,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { IconLink, IconLinkOff } from '@tabler/icons-react';
import { Link } from 'react-router';
import { useShell } from '@/shell';
import { useAllPosts } from '../../api/hooks';
import { KIND_HINT, KIND_LABEL, KINDS, LANG_LABEL, LANGS, type Kind, type Lang } from '../../api/types';
import { livePostUrl } from '../../site';
import { useEditor } from '../context';
import { KIND_FIELDS, MAX, type DetailField } from '../form';
import { translationsOf } from '../translate';
import { TermPicker } from '../TermPicker';

const DETAIL_LABEL: Record<DetailField, { label: string; placeholder?: string; type?: string }> = {
  external_url: { label: 'External URL', placeholder: 'https://' },
  event_name: { label: 'Event' },
  event_date: { label: 'Event date', type: 'date' },
  slides_url: { label: 'Slides URL', placeholder: 'https://' },
  video_url: { label: 'Recording URL', placeholder: 'https://' },
};

export function PostPanel({
  slugLinked,
  setSlugLinked,
}: {
  slugLinked: boolean;
  setSlugLinked: (v: boolean) => void;
}) {
  const { draft } = useEditor();
  const { config } = useShell();
  const { form, base, slugError } = draft;
  const v = form.values;
  const posts = useAllPosts();
  const translations = base ? translationsOf(base, posts.data ?? []) : [];
  const published = base?.status === 'published';

  return (
    <Stack gap="md">
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Kind
        </Text>
        <SegmentedControl
          fullWidth
          size="xs"
          value={v.kind}
          onChange={(k) => form.setFieldValue('kind', k as Kind)}
          data={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
        />
        <Text size="xs" c="dimmed">
          {KIND_HINT[v.kind]}
        </Text>
      </Stack>

      <Select
        label="Language"
        data={LANGS.map((l) => ({ value: l, label: LANG_LABEL[l] }))}
        value={v.lang}
        onChange={(l) => l && form.setFieldValue('lang', l as Lang)}
        allowDeselect={false}
        disabled={published}
        description={published ? 'Unpublish to change the language.' : undefined}
      />

      <TextInput
        label="Slug"
        data-field="slug"
        value={v.slug}
        onChange={(e) => {
          setSlugLinked(false);
          form.setFieldValue('slug', e.currentTarget.value.toLowerCase());
        }}
        error={form.errors.slug ?? (v.title.trim() && slugError ? slugError : undefined)}
        description={
          v.slug && !slugError ? (
            <Text span size="xs" ff="monospace" c="dimmed">
              {livePostUrl(config.siteUrl, v.lang, v.slug).replace(/^https?:\/\//, '')}
            </Text>
          ) : undefined
        }
        rightSection={
          !published && (
            <Tooltip label={slugLinked ? 'Follows the title. Click to stop.' : 'Follow the title again'}>
              <ActionIcon
                aria-label={slugLinked ? 'Stop following the title' : 'Follow the title'}
                onClick={() => setSlugLinked(!slugLinked)}
              >
                {slugLinked ? <IconLink size={16} /> : <IconLinkOff size={16} />}
              </ActionIcon>
            </Tooltip>
          )
        }
        styles={{ input: { fontFamily: 'var(--mantine-font-family-monospace)' } }}
      />

      <TermPicker
        kind="topics"
        label="Topics"
        field="topic_ids"
        value={v.topic_ids}
        onChange={(ids) => form.setFieldValue('topic_ids', ids)}
        max={MAX.topics}
        error={form.errors.topic_ids}
        description="One to three. Readers browse by topic."
      />

      <TagsInput
        label="Tags"
        data-field="tags"
        value={v.tags}
        onChange={(tags) =>
          form.setFieldValue(
            'tags',
            tags.map((t) => t.slice(0, MAX.tag)),
          )
        }
        maxTags={MAX.tags}
        placeholder={v.tags.length ? '' : 'Free keywords, Enter to add'}
        clearable
        error={form.errors.tags}
      />

      <Group align="flex-start" gap="xs" wrap="nowrap">
        <div style={{ flex: 1 }}>
          <TermPicker
            kind="series"
            label="Series"
            field="series"
            value={v.series ? [v.series.series_id] : []}
            onChange={(ids) => {
              const id = ids[0];
              if (!id) return form.setFieldValue('series', null);
              const taken = (posts.data ?? [])
                .filter((p) => p.lang === v.lang && p.series?.series_id === id && p.id !== base?.id)
                .map((p) => p.series?.position ?? 0);
              form.setFieldValue('series', { series_id: id, position: Math.max(0, ...taken) + 1 });
            }}
            max={1}
            error={form.errors.series}
          />
        </div>
        {v.series && (
          <NumberInput
            label="Part"
            w={80}
            min={1}
            max={1000}
            value={v.series.position}
            onChange={(n) =>
              v.series && form.setFieldValue('series', { ...v.series, position: Number(n) || 1 })
            }
            error={form.errors['series.position']}
          />
        )}
      </Group>

      {KIND_FIELDS[v.kind].map((field) => (
        <TextInput
          key={field}
          label={DETAIL_LABEL[field].label}
          placeholder={DETAIL_LABEL[field].placeholder}
          type={DETAIL_LABEL[field].type}
          data-field={`details.${field}`}
          {...form.getInputProps(`details.${field}`)}
        />
      ))}

      <TextInput
        label="Translation key"
        data-field="translation_key"
        description="Posts with the same key are translations of each other."
        {...form.getInputProps('translation_key')}
        styles={{ input: { fontFamily: 'var(--mantine-font-family-monospace)' } }}
      />
      {translations.length > 0 && (
        <Stack gap={2}>
          <Text size="xs" c="dimmed">
            Translations
          </Text>
          {translations.map((t) => (
            <Anchor key={t.id} component={Link} to={`/content/posts/${t.id}`} size="sm">
              {t.lang.toUpperCase()} · {t.title}
            </Anchor>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
