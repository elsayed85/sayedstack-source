import {
  ActionIcon,
  Button,
  Card,
  Group,
  Modal,
  Skeleton,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconPencil, IconTags, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { EmptyState, ErrorState, notifyProblem, Page, PageHeader, unwrap } from '@/shell';
import { useTopics } from '../api/hooks';
import { useAskApi } from '../api/client';
import { keys } from '../api/keys';
import type { Topic, TopicIn } from '../api/types';

function TopicEditor({ topic, close }: { topic: Topic | 'new'; close: () => void }) {
  const api = useAskApi();
  const qc = useQueryClient();
  const [slug, setSlug] = useState(topic === 'new' ? '' : topic.slug);
  const [translations, setTranslations] = useState<TopicIn['translations']>(
    topic === 'new' ? { en: { name: '', description: '' } } : topic.translations,
  );
  const [saving, setSaving] = useState(false);
  const set = (lang: string, field: 'name' | 'description', value: string) =>
    setTranslations((current) => ({
      ...current,
      [lang]: {
        name: current[lang]?.name ?? '',
        description: current[lang]?.description ?? '',
        [field]: value,
      },
    }));
  const save = async () => {
    setSaving(true);
    try {
      const body = {
        slug,
        translations: Object.fromEntries(
          Object.entries(translations).filter(([, value]) => value.name.trim()),
        ),
      };
      if (topic === 'new') await unwrap(api.POST('/ask/v1/admin/topics', { body }));
      else
        await unwrap(
          api.PUT('/ask/v1/admin/topics/{topic_id}', { params: { path: { topic_id: topic.id } }, body }),
        );
      await qc.invalidateQueries({ queryKey: keys.topics });
      close();
    } catch (e) {
      notifyProblem(e, "Couldn't save topic");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal opened onClose={close} title={topic === 'new' ? 'New Ask topic' : 'Edit Ask topic'}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Stack>
          <TextInput
            label="Slug"
            required
            maxLength={200}
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />
          {(['en', 'de', 'ar'] as const).map((lang) => (
            <Stack gap="xs" key={lang}>
              <TextInput
                label={`${lang === 'en' ? 'English' : lang === 'de' ? 'German' : 'Arabic'} name`}
                dir={lang === 'ar' ? 'rtl' : 'ltr'}
                required={lang === 'en'}
                value={translations[lang]?.name ?? ''}
                onChange={(e) => set(lang, 'name', e.target.value)}
              />
              <Textarea
                label={`${lang.toUpperCase()} description`}
                dir={lang === 'ar' ? 'rtl' : 'ltr'}
                value={translations[lang]?.description ?? ''}
                onChange={(e) => set(lang, 'description', e.target.value)}
              />
            </Stack>
          ))}
          <Button type="submit" loading={saving}>
            Save topic
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
export function TopicsPage() {
  const topics = useTopics();
  const api = useAskApi();
  const qc = useQueryClient();
  const [search, setSearch] = useSearchParams();
  const [editing, setEditing] = useState<Topic | 'new' | null>(search.has('new') ? 'new' : null);
  const close = () => {
    setEditing(null);
    setSearch({});
  };
  const remove = (topic: Topic) =>
    modals.openConfirmModal({
      title: 'Delete this Ask topic?',
      children: 'Topics assigned to questions must be removed from those questions first.',
      labels: { confirm: 'Delete topic', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => {
        void unwrap(
          api.DELETE('/ask/v1/admin/topics/{topic_id}', { params: { path: { topic_id: topic.id } } }),
        )
          .then(() => qc.invalidateQueries({ queryKey: keys.topics }))
          .catch((e) => notifyProblem(e, "Couldn't delete topic"));
      },
    });
  return (
    <Page width={1000}>
      <PageHeader
        title="Ask topics"
        description="Curated topics for public questions. Work conversations keep their own details."
        actions={<Button onClick={() => setEditing('new')}>New Ask topic</Button>}
      />
      {topics.isPending ? (
        <Skeleton h={200} />
      ) : topics.isError ? (
        <ErrorState error={topics.error} onRetry={() => void topics.refetch()} />
      ) : !topics.data.length ? (
        <EmptyState
          icon={<IconTags />}
          title="No Ask topics yet"
          message="Create a topic to group public questions."
        />
      ) : (
        <Card withBorder p={0}>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Name</Table.Th>
                <Table.Th>Slug</Table.Th>
                <Table.Th>Questions</Table.Th>
                <Table.Th>Actions</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {topics.data.map((topic) => (
                <Table.Tr key={topic.id}>
                  <Table.Td>
                    <Text fw={500}>{topic.translations.en?.name ?? topic.slug}</Text>
                  </Table.Td>
                  <Table.Td>{topic.slug}</Table.Td>
                  <Table.Td>{topic.question_count}</Table.Td>
                  <Table.Td>
                    <Group gap="xs">
                      <ActionIcon
                        aria-label={`Edit ${topic.translations.en?.name}`}
                        onClick={() => setEditing(topic)}
                      >
                        <IconPencil size={16} />
                      </ActionIcon>
                      <ActionIcon
                        aria-label={`Delete ${topic.translations.en?.name}`}
                        color="red"
                        onClick={() => remove(topic)}
                      >
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
      {editing && <TopicEditor topic={editing} close={close} />}
    </Page>
  );
}
