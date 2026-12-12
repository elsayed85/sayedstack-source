/** Create or edit a topic or series: slug plus a name and description per language (English required). */
import {
  Alert,
  Anchor,
  Box,
  Button,
  Drawer,
  Group,
  Stack,
  Tabs,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { modals } from '@mantine/modals';
import { IconAlertTriangle, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { ApiProblem } from '@/shell';
import { fieldErrors, notifyDone, notifyProblem, toProblem } from '@/shell';
import { useTermMutations } from '../api/hooks';
import { LANG_LABEL, LANGS, type Lang, type Term, type TermKind } from '../api/types';
import { slugify } from '../editor/slug';
import { emptyTermForm, filled, fromTerm, toTermIn, type TermForm } from './termForm';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NOUN: Record<TermKind, string> = { topics: 'topic', series: 'series' };

type Props = {
  kind: TermKind;
  /** null: closed. 'new': create. A term: edit it. */
  term: Term | 'new' | null;
  onClose: () => void;
  onSaved?: (term: Term) => void;
};

export function TermDrawer({ kind, term, onClose, onSaved }: Props) {
  const noun = NOUN[kind];
  const title = term === 'new' ? `New ${noun}` : term ? `Edit ${noun}` : '';
  return (
    <Drawer opened={term !== null} onClose={onClose} position="right" size="md" title={title}>
      {term !== null && (
        <TermFormBody
          key={term === 'new' ? 'new' : term.id}
          kind={kind}
          term={term}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Drawer>
  );
}

function TermFormBody({ kind, term, onClose, onSaved }: Props & { term: Term | 'new' }) {
  const noun = NOUN[kind];
  const isNew = term === 'new';
  const mutations = useTermMutations(kind);
  const [lang, setLang] = useState<Lang>('en');
  const [slugLinked, setSlugLinked] = useState(isNew);
  const [busy, setBusy] = useState(false);
  const [deleteProblem, setDeleteProblem] = useState<ApiProblem | null>(null);
  const form = useForm<TermForm>({
    mode: 'controlled',
    initialValues: isNew ? emptyTermForm() : fromTerm(term),
    validate: {
      slug: (s) =>
        !s
          ? 'Write the slug in Latin letters, for example "mcp".'
          : SLUG.test(s) && s.length <= 80
            ? null
            : 'Use lowercase letters, digits and single hyphens.',
      translations: {
        en: { name: (n) => (n.trim() ? null : 'English needs a name.') },
        de: {
          description: (d, v) =>
            d.trim() && !v.translations.de.name.trim() ? 'Add a name or clear the description.' : null,
        },
        ar: {
          description: (d, v) =>
            d.trim() && !v.translations.ar.name.trim() ? 'Add a name or clear the description.' : null,
        },
      },
    },
  });

  const submit = form.onSubmit(
    async (values) => {
      setBusy(true);
      try {
        const saved = isNew
          ? await mutations.create(toTermIn(values))
          : await mutations.update(term.id, toTermIn(values));
        notifyDone(isNew ? `${noun[0]?.toUpperCase()}${noun.slice(1)} created` : 'Saved');
        onSaved?.(saved);
        onClose();
      } catch (e) {
        const problem = toProblem(e);
        if (problem.slug === 'slug-taken')
          form.setFieldError('slug', problem.detail ?? 'Another one already uses this slug.');
        else if (Object.keys(fieldErrors(problem)).length) form.setErrors(fieldErrors(problem));
        else notifyProblem(problem, "Couldn't save");
      } finally {
        setBusy(false);
      }
    },
    (errors) => {
      const bad = LANGS.find((l) => Object.keys(errors).some((k) => k.startsWith(`translations.${l}`)));
      if (bad) setLang(bad);
    },
  );

  const remove = () => {
    if (isNew) return;
    modals.openConfirmModal({
      title: `Delete “${term.translations.en?.name ?? term.slug}”?`,
      children: `The ${noun} is deleted for good. Content refuses while posts still use it.`,
      labels: { confirm: 'Delete', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        try {
          await mutations.remove(term.id);
          notifyDone(`Deleted`);
          onClose();
        } catch (e) {
          const problem = toProblem(e);
          if (problem.slug === 'in-use') setDeleteProblem(problem);
          else notifyProblem(problem, "Couldn't delete");
        }
      },
    });
  };

  const v = form.values;
  return (
    <form onSubmit={submit} noValidate>
      <Stack gap="md">
        <Tabs value={lang} onChange={(l) => setLang((l as Lang) ?? 'en')} keepMounted={false}>
          <Tabs.List>
            {LANGS.map((l) => (
              <Tabs.Tab
                key={l}
                value={l}
                rightSection={
                  <Box
                    w={6}
                    h={6}
                    bg={filled(v, l) ? 'teal' : 'gray.5'}
                    style={{ borderRadius: 3 }}
                    aria-hidden
                  />
                }
              >
                {LANG_LABEL[l]}
                {l === 'en' ? '' : ' (optional)'}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          {LANGS.map((l) => (
            <Tabs.Panel key={l} value={l} pt="sm">
              <Stack gap="sm">
                <TextInput
                  label="Name"
                  required={l === 'en'}
                  data-autofocus={l === 'en' || undefined}
                  dir={l === 'ar' ? 'rtl' : undefined}
                  {...form.getInputProps(`translations.${l}.name`)}
                  onChange={(e) => {
                    const name = e.currentTarget.value;
                    form.setFieldValue(`translations.${l}.name`, name);
                    if (l === 'en' && slugLinked) form.setFieldValue('slug', slugify(name));
                  }}
                />
                <Textarea
                  label="Description"
                  description="Shown on the site's page for it."
                  autosize
                  minRows={2}
                  dir={l === 'ar' ? 'rtl' : undefined}
                  {...form.getInputProps(`translations.${l}.description`)}
                />
              </Stack>
            </Tabs.Panel>
          ))}
        </Tabs>
        <TextInput
          label="Slug"
          description={
            slugLinked ? 'Follows the English name until you edit it.' : 'Part of the address on the site.'
          }
          {...form.getInputProps('slug')}
          onChange={(e) => {
            setSlugLinked(false);
            form.setFieldValue('slug', e.currentTarget.value);
          }}
          styles={{ input: { fontFamily: 'var(--mantine-font-family-monospace)' } }}
        />
        {deleteProblem && (
          <Alert
            color="orange"
            icon={<IconAlertTriangle size={18} />}
            title={deleteProblem.title}
            withCloseButton
            onClose={() => setDeleteProblem(null)}
          >
            <Text size="sm">{deleteProblem.detail}</Text>
            {!isNew && kind === 'topics' && (
              <Anchor component={Link} to={`/content/posts?topic=${term.id}`} size="sm" onClick={onClose}>
                Show posts
              </Anchor>
            )}
            {!isNew && kind === 'series' && (
              <Text size="sm" mt={4}>
                Open each part and clear its Series field, or delete it.
              </Text>
            )}
          </Alert>
        )}
        <Group justify="space-between" mt="sm">
          {!isNew ? (
            <Button variant="subtle" color="red" leftSection={<IconTrash size={16} />} onClick={remove}>
              Delete {noun}
            </Button>
          ) : (
            <span />
          )}
          <Group gap="xs">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              {isNew ? `Create ${noun}` : 'Save'}
            </Button>
          </Group>
        </Group>
      </Stack>
    </form>
  );
}
