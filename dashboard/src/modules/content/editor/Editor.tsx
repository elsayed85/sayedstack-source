import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Group,
  Menu,
  SegmentedControl,
  Stack,
  Tabs,
  Text,
  Textarea,
  Tooltip,
} from '@mantine/core';
import { useHotkeys, useLocalStorage, useMediaQuery } from '@mantine/hooks';
import { modals } from '@mantine/modals';
import {
  IconArrowBackUp,
  IconArrowLeft,
  IconCopy,
  IconDots,
  IconExternalLink,
  IconLanguage,
  IconLayoutSidebarRight,
  IconPhoto,
  IconPlus,
  IconRestore,
  IconTrash,
} from '@tabler/icons-react';
import type { ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ApiProblem,
  notifyDone,
  notifyProblem,
  onBeforeSignIn,
  Shortcut,
  stashEdits,
  useShell,
  useUnsavedGuard,
} from '@/shell';
import { useAllPosts, usePostMutations } from '../api/hooks';
import { LANG_LABEL, LANGS, type AdminPost, type Lang } from '../api/types';
import { livePostUrl } from '../site';
import { StatusBadge, When } from '../ui';
import { BodyEditor } from './BodyEditor';
import { ConflictDialog } from './ConflictDialog';
import { EditorContext, panelFor, type PanelTab } from './context';
import { Counter } from './CountedInput';
import classes from './Editor.module.css';
import { MAX, toPostIn, type PostForm } from './form';
import { InsertMenu, useBodyInsert } from './InsertMenu';
import { ChecksPanel } from './panels/ChecksPanel';
import { CoverPanel } from './panels/CoverPanel';
import { PostPanel } from './panels/PostPanel';
import { SeoPanel } from './panels/SeoPanel';
import { SourcePanel } from './panels/SourcePanel';
import { PublishButton } from './PublishButton';
import { slugify } from './slug';
import { translationsOf } from './translate';
import { usePostDraft, type SaveState } from './usePostDraft';
import { useSitePreview } from './useSitePreview';
import { BodyPreview, type PreviewMode } from './BodyPreview';

type View = 'write' | 'split' | 'preview';
const VIEWS: View[] = ['write', 'split', 'preview'];
const VIEW_LABEL: Record<View, string> = { write: 'Write', split: 'Split', preview: 'Preview' };

function SaveStatus({
  state,
  published,
  base,
}: {
  state: SaveState;
  published: boolean;
  base: AdminPost | null;
}) {
  const text: Record<SaveState, string> = {
    new: 'New draft',
    saving: 'Saving…',
    saved: 'Saved',
    dirty: published ? 'Published · unsaved changes' : 'Unsaved changes',
    conflict: 'Changed elsewhere',
    invalid: 'Not saved: check the highlighted fields',
  };
  const color =
    state === 'dirty' && published
      ? 'orange'
      : state === 'invalid' || state === 'conflict'
        ? 'red'
        : 'dimmed';
  return (
    <Text size="sm" c={color} aria-live="polite" truncate="end" miw={0}>
      {text[state]}
      {state === 'saved' && base && (
        <Text span c="dimmed" size="sm">
          {' · '}
          <When at={base.updated_at} />
        </Text>
      )}
    </Text>
  );
}

export type EditorProps = {
  post: AdminPost | null;
  initial: PostForm;
  stashKey: string;
  restored: boolean;
  source?: AdminPost | null;
  onCreated: (post: AdminPost) => void;
};

export function Editor({ post, initial, stashKey, restored, source, onCreated }: EditorProps) {
  const navigate = useNavigate();
  const { config } = useShell();
  const mutations = usePostMutations();
  const posts = useAllPosts();
  const draft = usePostDraft({ post, initial, onCreated, restored });
  const { form, base, dirty, published, state, canSave } = draft;
  const v = form.values;

  const [tab, setTab] = useState<PanelTab>(source ? 'source' : 'post');
  const [panelOpen, setPanelOpen] = useState(true);
  // Writing with the preview beside it is the default; narrow screens fall back to Write.
  const [savedView, setView] = useLocalStorage<View>({ key: 'dashboard.editor.view', defaultValue: 'split' });
  const [previewMode, setPreviewMode] = useLocalStorage<PreviewMode>({
    key: 'dashboard.editor.previewMode',
    defaultValue: 'site',
  });
  // Side by side needs room: narrow screens switch between Write and Preview only.
  const wide = useMediaQuery('(min-width: 62em)', true, { getInitialValueInEffect: false });
  const view: View = !wide && savedView === 'split' ? 'write' : savedView;
  const views: View[] = wide ? VIEWS : ['write', 'preview'];
  const site = useSitePreview({
    enabled: view !== 'write' && previewMode === 'site',
    postId: base?.id ?? null,
    post: toPostIn(v),
  });
  const [slugLinked, setSlugLinkedState] = useState(
    !post || (post.status === 'draft' && post.slug === slugify(post.title)),
  );
  const [busy, setBusy] = useState<'publish' | null>(null);
  const [showRestored, setShowRestored] = useState(restored);
  const codeRef = useRef<ReactCodeMirrorRef>(null);
  const insert = useBodyInsert(codeRef);

  const setSlugLinked = (linked: boolean) => {
    setSlugLinkedState(linked);
    if (linked) form.setFieldValue('slug', slugify(form.getValues().title));
  };

  const focusField = useCallback((field: string) => {
    const target = panelFor(field);
    if (target) {
      setPanelOpen(true);
      setTab(target);
    }
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-field="${field}"]`);
      const input = el?.matches('input, textarea, [contenteditable], [role="button"], button')
        ? el
        : el?.querySelector<HTMLElement>('input, textarea, [contenteditable]');
      (input ?? el)?.focus();
      (input ?? el)?.scrollIntoView?.({ block: 'center' });
    }, 60);
  }, []);

  const liveUrl = base ? livePostUrl(config.siteUrl, base.lang, base.slug) : null;

  const save = useCallback(async () => {
    if (!canSave) {
      notifyProblem(
        new ApiProblem({
          type: 'not-ready',
          title: 'Not saved yet',
          status: 0,
          detail: 'Write a title and a slug first.',
        }),
      );
      focusField(form.getValues().title.trim() ? 'slug' : 'title');
      return null;
    }
    const saved = await draft.save();
    if (saved && saved.status === 'published') notifyDone('Live post updated');
    return saved;
  }, [canSave, draft, focusField, form]);

  const publish = useCallback(async () => {
    let current = draft.base;
    if (!current || draft.dirty) current = await draft.save();
    if (!current) return;
    setBusy('publish');
    try {
      const result = await mutations.publish(current.id);
      draft.setPost(result);
      notifyDone(
        'Published',
        <Anchor
          href={livePostUrl(config.siteUrl, result.lang, result.slug)}
          target="_blank"
          rel="noopener"
          size="sm"
        >
          View live
        </Anchor>,
      );
    } catch (error) {
      if (error instanceof ApiProblem && error.slug === 'publish-blocked') {
        draft.setPost({ ...current, checks: error.checks });
        setTab('checks');
      }
      notifyProblem(error, "Couldn't publish");
    } finally {
      setBusy(null);
    }
  }, [draft, mutations, config.siteUrl]);

  const confirmPublish = () =>
    modals.openConfirmModal({
      title: 'Publish this post?',
      children: 'It appears on the site at once.',
      labels: { confirm: 'Publish', cancel: 'Cancel' },
      onConfirm: () => void publish(),
    });

  const unpublish = () =>
    modals.openConfirmModal({
      title: 'Move back to drafts?',
      children: 'The post disappears from the site at once. You can publish it again later.',
      labels: { confirm: 'Unpublish', cancel: 'Cancel' },
      confirmProps: { color: 'orange' },
      onConfirm: async () => {
        if (!base) return;
        try {
          draft.setPost(await mutations.unpublish(base.id));
          notifyDone('Moved back to drafts');
        } catch (e) {
          notifyProblem(e, "Couldn't unpublish");
        }
      },
    });

  const remove = () =>
    modals.openConfirmModal({
      title: 'Delete this post?',
      children: published
        ? 'It is published: it disappears from the site, and the post is deleted for good.'
        : 'The draft is deleted for good.',
      labels: { confirm: 'Delete', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        if (!base) return;
        try {
          await mutations.remove(base.id);
          navigate('/content/posts', { state: { unguarded: true } });
          notifyDone('Post deleted');
        } catch (e) {
          notifyProblem(e, "Couldn't delete");
        }
      },
    });

  const translate = async (lang: Lang) => {
    if (!base) return;
    if (dirty && published) {
      notifyProblem(
        new ApiProblem({
          type: 'unsaved',
          title: 'Save first',
          status: 0,
          detail: 'Update the live post or undo your changes, then translate.',
        }),
      );
      return;
    }
    let current: AdminPost | null = dirty ? await draft.save() : base;
    if (!current) return;
    if (!current.translation_key) {
      form.setFieldValue('translation_key', current.slug);
      current = await draft.save();
      if (!current) return;
    }
    navigate(`/content/posts/new?from=${current.id}&lang=${lang}`, { state: { unguarded: true } });
  };

  useHotkeys(
    [
      ['mod+S', () => void save()],
      ['mod+shift+P', () => !published && base && confirmPublish()],
      ['mod+\\', () => setView(views[(views.indexOf(view) + 1) % views.length] ?? 'write')],
      ['mod+.', () => setPanelOpen((o) => !o)],
    ],
    [],
    true,
  );

  useUnsavedGuard(dirty, {
    flush: async () => !published && canSave && (await draft.save()) !== null,
  });

  useEffect(
    () =>
      onBeforeSignIn(() => {
        if (draft.dirty) stashEdits(draft.base ? `post:${draft.base.id}` : stashKey, form.getValues());
      }),
    [draft.dirty, draft.base, form, stashKey],
  );

  const translations = base ? translationsOf(base, posts.data ?? []) : [];
  const checks = base?.checks ?? [];
  const errorCount = checks.filter((c) => c.level === 'error').length;

  return (
    <EditorContext.Provider value={{ draft, tab, setTab, focusField }}>
      <div className={classes.layout} data-panel={panelOpen ? 'open' : 'closed'} data-view={view}>
        <header className={classes.header}>
          <Tooltip label="All posts">
            <ActionIcon component={Link} to="/content/posts" aria-label="All posts" size="lg">
              <IconArrowLeft size={18} />
            </ActionIcon>
          </Tooltip>
          <Group gap="xs" wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
            {base && <StatusBadge status={base.status} />}
            <SaveStatus state={state} published={published} base={base} />
          </Group>
          <SegmentedControl
            value={view}
            onChange={(next) => setView(next as View)}
            data={views.map((value) => ({ value, label: VIEW_LABEL[value] }))}
            aria-label="Body view"
            size="xs"
          />
          {published ? (
            <>
              {liveUrl && (
                <Button
                  component="a"
                  href={liveUrl}
                  target="_blank"
                  rel="noopener"
                  variant="default"
                  leftSection={<IconExternalLink size={16} />}
                >
                  View live
                </Button>
              )}
              <Button
                onClick={() => void save()}
                disabled={!dirty}
                loading={state === 'saving'}
                rightSection={<Shortcut keys="mod+s" />}
              >
                Update live post
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="default"
                onClick={() => void save()}
                disabled={!dirty}
                rightSection={<Shortcut keys="mod+s" />}
              >
                Save
              </Button>
              <PublishButton onPublish={() => void publish()} busy={busy === 'publish'} />
            </>
          )}
          <Tooltip label="Side panel">
            <ActionIcon
              onClick={() => setPanelOpen((o) => !o)}
              aria-label="Toggle side panel"
              size="lg"
              visibleFrom="md"
            >
              <IconLayoutSidebarRight size={18} />
            </ActionIcon>
          </Tooltip>
          <Menu width={240}>
            <Menu.Target>
              <ActionIcon aria-label="More actions" size="lg">
                <IconDots size={18} />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              {base && (
                <>
                  <Menu.Label>Translations</Menu.Label>
                  {LANGS.filter((l) => l !== base.lang).map((lang) => {
                    const existing = translations.find((t) => t.lang === lang);
                    return existing ? (
                      <Menu.Item
                        key={lang}
                        component={Link}
                        to={`/content/posts/${existing.id}`}
                        leftSection={<IconLanguage size={16} />}
                      >
                        Open the {LANG_LABEL[lang]} version
                      </Menu.Item>
                    ) : (
                      <Menu.Item
                        key={lang}
                        leftSection={<IconLanguage size={16} />}
                        onClick={() => void translate(lang)}
                      >
                        Translate to {LANG_LABEL[lang]}
                      </Menu.Item>
                    );
                  })}
                  <Menu.Divider />
                </>
              )}
              {published && liveUrl && (
                <Menu.Item
                  leftSection={<IconCopy size={16} />}
                  onClick={() =>
                    void navigator.clipboard?.writeText(liveUrl).then(() => notifyDone('Link copied'))
                  }
                >
                  Copy live link
                </Menu.Item>
              )}
              {published && (
                <Menu.Item leftSection={<IconArrowBackUp size={16} />} onClick={unpublish}>
                  Unpublish
                </Menu.Item>
              )}
              {base && (
                <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={remove}>
                  Delete post
                </Menu.Item>
              )}
              {!base && <Menu.Item disabled>Save the draft to see more</Menu.Item>}
            </Menu.Dropdown>
          </Menu>
        </header>

        <main className={classes.main}>
          <div className={classes.mainInner}>
            <Stack gap="xs">
              {showRestored && (
                <Alert
                  color="blue"
                  variant="light"
                  icon={<IconRestore size={18} />}
                  withCloseButton
                  onClose={() => setShowRestored(false)}
                >
                  Restored your unsaved changes from before you signed in again.
                </Alert>
              )}
              {source && (
                <Alert color="grape" variant="light" icon={<IconLanguage size={18} />}>
                  Translating from {LANG_LABEL[source.lang]}: <b>{source.title}</b>. The original is in the
                  Source tab.
                </Alert>
              )}
              <Textarea
                aria-label="Title"
                placeholder="Title"
                variant="unstyled"
                autosize
                minRows={1}
                autoFocus={!post}
                data-field="title"
                classNames={{ input: classes.titleInput }}
                value={v.title}
                error={form.errors.title}
                maxLength={MAX.title}
                dir="auto"
                onChange={(e) => {
                  const title = e.currentTarget.value.replace(/\n/g, ' ');
                  form.setFieldValue('title', title);
                  if (slugLinked && !published) form.setFieldValue('slug', slugify(title));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    document.querySelector<HTMLElement>('[data-field="description"]')?.focus();
                  }
                }}
              />
              <Textarea
                aria-label="Description"
                placeholder="One or two sentences for listings and search results"
                variant="unstyled"
                autosize
                minRows={1}
                data-field="description"
                classNames={{ input: classes.descriptionInput }}
                dir="auto"
                {...form.getInputProps('description')}
                rightSection={
                  v.description ? <Counter length={v.description.length} max={MAX.description} /> : null
                }
                rightSectionWidth={70}
              />
              {view !== 'preview' && (
                <div className={classes.bodyToolbar}>
                  <Button
                    size="compact-sm"
                    variant="subtle"
                    color="gray"
                    leftSection={<IconPlus size={14} />}
                    rightSection={<Shortcut keys="mod+i" />}
                    onClick={insert.open}
                  >
                    Insert block
                  </Button>
                  <Button
                    size="compact-sm"
                    variant="subtle"
                    color="gray"
                    leftSection={<IconPhoto size={14} />}
                    onClick={insert.pickImage}
                  >
                    Image
                  </Button>
                  <Text size="xs" c="dimmed" className={classes.bodyHint} truncate="end" visibleFrom="sm">
                    Markdown · paste or drop images · / on an empty line for blocks
                  </Text>
                </div>
              )}
              <Box className={classes.bodyGrid} data-view={view} mt="sm">
                {view !== 'preview' && (
                  <BodyEditor
                    ref={codeRef}
                    value={v.body_mdx}
                    onChange={(body) => form.setFieldValue('body_mdx', body)}
                    onOpenInsert={insert.open}
                    onFiles={insert.uploadFiles}
                  />
                )}
                {view !== 'write' && (
                  <BodyPreview
                    mode={previewMode}
                    onMode={setPreviewMode}
                    site={site}
                    body={v.body_mdx}
                    title={v.title}
                  />
                )}
              </Box>
            </Stack>
          </div>
        </main>

        <aside className={classes.aside} aria-label="Post settings">
          <Tabs value={tab} onChange={(t) => setTab((t as PanelTab) ?? 'post')} keepMounted={false}>
            <Tabs.List grow>
              <Tabs.Tab value="post">Post</Tabs.Tab>
              <Tabs.Tab value="cover">Cover</Tabs.Tab>
              <Tabs.Tab value="seo">SEO</Tabs.Tab>
              <Tabs.Tab
                value="checks"
                rightSection={
                  checks.length > 0 ? (
                    <Badge size="xs" circle color={errorCount ? 'red' : 'orange'} variant="filled">
                      {errorCount || checks.length}
                    </Badge>
                  ) : undefined
                }
              >
                Checks
              </Tabs.Tab>
              {source && <Tabs.Tab value="source">Source</Tabs.Tab>}
            </Tabs.List>
            <Box p="md">
              <Tabs.Panel value="post">
                <PostPanel slugLinked={slugLinked} setSlugLinked={setSlugLinked} />
              </Tabs.Panel>
              <Tabs.Panel value="cover">
                <CoverPanel />
              </Tabs.Panel>
              <Tabs.Panel value="seo">
                <SeoPanel />
              </Tabs.Panel>
              <Tabs.Panel value="checks">
                <ChecksPanel />
              </Tabs.Panel>
              {source && (
                <Tabs.Panel value="source">
                  <SourcePanel source={source} />
                </Tabs.Panel>
              )}
            </Box>
          </Tabs>
        </aside>
      </div>
      <ConflictDialog />
      <InsertMenu insert={insert} />
    </EditorContext.Provider>
  );
}
