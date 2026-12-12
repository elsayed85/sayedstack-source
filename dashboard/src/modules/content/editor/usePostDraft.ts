/**
 * The editor's state: form values, the last saved post, and saving. Drafts save themselves 1.5 s after typing
 * stops; a published post never does (half-typed edits would go live), it saves on ⌘S or "Update live post".
 * A revision conflict stops autosave until the person chooses which version wins.
 */
import { useForm } from '@mantine/form';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiProblem, fieldErrors, notifyProblem } from '@/shell';
import { usePostMutations } from '../api/hooks';
import type { AdminPost } from '../api/types';
import { fingerprint, fromPost, toPostIn, toReplaceIn, type PostForm } from './form';
import { slugProblem } from './slug';

export const AUTOSAVE_MS = 1500;

export type SaveState = 'new' | 'saving' | 'saved' | 'dirty' | 'conflict' | 'invalid';

export function usePostDraft(options: {
  post: AdminPost | null;
  initial: PostForm;
  onCreated: (post: AdminPost) => void;
  /** Restored edits count as unsaved; otherwise a new post is clean until it is touched. */
  restored?: boolean;
}) {
  const mutations = usePostMutations();
  const form = useForm<PostForm>({ mode: 'controlled', initialValues: options.initial });
  const [base, setBase] = useState<AdminPost | null>(options.post);
  const baseRef = useRef(base);
  const [savedPrint, setSavedPrint] = useState<string | null>(() => {
    if (options.post) return fingerprint(fromPost(options.post));
    return options.restored ? null : fingerprint(options.initial);
  });
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<number | null>(null);
  const [failedPrint, setFailedPrint] = useState<string | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const onCreated = useRef(options.onCreated);
  useEffect(() => {
    onCreated.current = options.onCreated;
  });

  const values = form.values;
  const print = fingerprint(values);
  const dirty = print !== savedPrint;
  const published = base?.status === 'published';
  const slugError = slugProblem(values.slug);
  const canSave = values.title.trim() !== '' && slugError === null;

  const accept = useCallback((post: AdminPost, sentPrint: string) => {
    baseRef.current = post;
    setBase(post);
    setSavedPrint(sentPrint);
    setFailedPrint(null);
  }, []);

  const runSave = useCallback(
    async (revision?: number): Promise<AdminPost | null> => {
      const current = form.getValues();
      const sent = fingerprint(current);
      const existing = baseRef.current;
      setSaving(true);
      try {
        const post = existing
          ? await mutations.save(existing.id, toReplaceIn(current, revision ?? existing.revision))
          : await mutations.create(toPostIn(current));
        accept(post, sent);
        setConflict(null);
        form.clearErrors();
        if (!existing) onCreated.current(post);
        return post;
      } catch (error) {
        setFailedPrint(sent);
        if (error instanceof ApiProblem && error.slug === 'revision-conflict') {
          setConflict(error.currentRevision ?? -1);
        } else if (error instanceof ApiProblem && error.slug === 'slug-taken') {
          form.setFieldError('slug', error.detail ?? error.title);
        } else if (error instanceof ApiProblem && Object.keys(fieldErrors(error)).length) {
          form.setErrors(fieldErrors(error));
          notifyProblem(error, "Couldn't save");
        } else {
          notifyProblem(error, "Couldn't save");
        }
        return null;
      } finally {
        setSaving(false);
      }
    },
    [form, mutations, accept],
  );

  /** Saves now (queued behind a save in progress). Resolves to the saved post, or null if it failed. */
  const save = useCallback(
    (revision?: number) => {
      const next = chain.current.then(() => runSave(revision));
      chain.current = next.catch(() => undefined);
      return next;
    },
    [runSave],
  );

  useEffect(() => {
    if (published || !dirty || !canSave || conflict !== null || print === failedPrint) return;
    const timer = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [print, published, dirty, canSave, conflict, failedPrint, save]);

  /** Replace the form with the server's latest version (after a conflict). */
  const reset = useCallback(
    (post: AdminPost) => {
      const next = fromPost(post);
      form.setValues(next);
      accept(post, fingerprint(next));
      setConflict(null);
    },
    [form, accept],
  );

  const setPost = useCallback((post: AdminPost) => {
    baseRef.current = post;
    setBase(post);
  }, []);

  let state: SaveState;
  if (saving) state = 'saving';
  else if (conflict !== null) state = 'conflict';
  else if (!base && !dirty) state = 'new';
  else if (dirty && failedPrint === print) state = 'invalid';
  else if (dirty) state = 'dirty';
  else state = 'saved';

  return { form, base, dirty, published, state, slugError, canSave, conflict, save, reset, setPost };
}

export type PostDraft = ReturnType<typeof usePostDraft>;
