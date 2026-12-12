import { session } from '../lib/auth';
import { browserApi } from '../lib/ask/browser';
import { unwrap, problemMessage, type Thread } from '../lib/ask/client';
import { readReturnKey, returnLink } from '../lib/return-key';
import { renderMarkdown } from '../lib/markdown';
import { copyLink, openSignIn } from './global';
const root = document.querySelector<HTMLElement>('[data-thread-page]');
if (root) {
  let key = readReturnKey(location.hash);
  let id = root.dataset.threadId;
  let thread: Thread | undefined;
  let loading = false;
  let writing = false;
  const node = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const error = node<HTMLElement>('[data-thread-error]');
  const form = node<HTMLFormElement>('[data-reply-form]');
  const reply = node<HTMLTextAreaElement>('#reply');
  const edit = node<HTMLFormElement>('[data-edit-form]');
  const headers = () => (key ? { 'X-Ask-Key': key } : {});
  const params = () => ({ path: { thread_id: id! }, header: headers() });
  const showError = (e: unknown) => {
    error.textContent = problemMessage(e);
    error.hidden = false;
    node('[data-retry]').hidden = false;
  };
  function render(t: Thread) {
    thread = t;
    id = t.id;
    node('[data-thread-title]').textContent =
      t.title ||
      (t.work
        ? 'A work conversation with Sayed'
        : t.kind === 'question'
          ? 'Your question for Sayed'
          : 'A conversation with Sayed');
    node('[data-thread-visibility]').textContent =
      t.kind === 'question'
        ? 'Public question. Published only after review.'
        : 'Private. Only you and Sayed can read this.';
    const statuses: Record<string, string> = {
      pending: 'Waiting for review',
      open: 'Accepted · waiting for an answer',
      answered: 'Sayed answered',
      declined: 'This question was declined',
      awaiting_owner: 'Waiting for Sayed’s reply',
      awaiting_asker: 'Sayed replied · your turn',
      closed: 'Conversation closed · write to reopen',
    };
    node('[data-thread-status]').textContent = statuses[t.status] ?? t.status;
    const messages = node('[data-messages]');
    messages.replaceChildren();
    for (const m of t.messages) {
      const block = document.createElement('div');
      block.className = `message ${m.author === 'owner' ? 'message-sayed' : 'message-you'}`;
      const author = document.createElement('span');
      author.className = 'message-author';
      author.textContent = `${m.author === 'owner' ? 'Sayed' : 'You'} · ${new Date(m.created_at).toLocaleString()}`;
      const content = document.createElement('div');
      content.className = 'thread-markdown';
      content.dir = 'auto';
      content.innerHTML = renderMarkdown(m.body);
      block.append(author, content);
      messages.append(block);
    }
    form.hidden = t.kind !== 'conversation';
    edit.hidden = t.kind !== 'question' || t.status !== 'pending';
    node('[data-question-note]').hidden = t.kind !== 'question';
    if (!edit.hidden && !node<HTMLTextAreaElement>('#edit-question').value)
      node<HTMLTextAreaElement>('#edit-question').value =
        t.messages.find((m) => m.author === 'asker')?.body ?? '';
    const context = node('[data-thread-context]');
    context.replaceChildren();
    context.hidden = !t.post && !t.work;
    if (t.post) {
      const link = document.createElement('a');
      link.href = `https://sayedstack.com/blog/p/${t.post.id}`;
      link.textContent = `About a post: ${t.post.title}`;
      context.append(link);
    }
    if (t.work) {
      const work = document.createElement('p');
      work.textContent = [t.work.purpose, t.work.name, t.work.company, t.work.contact]
        .filter(Boolean)
        .join(' · ');
      context.append(work);
    }
    node('[data-delete]').hidden = false;
    node('[data-claim]').hidden = !key || !session().signedIn();
    node('[data-return-reminder]').hidden = !key;
    root!
      .querySelectorAll<HTMLElement>('[data-copy-thread]')
      .forEach((button) => (button.hidden = !key));
    node('[data-thread-bottom]').textContent = key
      ? 'Your return link is private. Save it and share it only if you want someone to read this thread.'
      : 'This thread belongs to your signed-in account.';
  }
  async function load() {
    if (loading || writing) return;
    loading = true;
    try {
      await session()
        .start()
        .catch(() => null);
      if (!key && !id) {
        node('[data-thread-status]').textContent =
          'Open the complete secret return link you saved after asking.';
        return;
      }
      if (!key && !session().signedIn()) {
        node('[data-thread-status]').textContent = 'Sign in to open your account’s thread.';
        node('[data-thread-sign-in]').hidden = false;
        return;
      }
      const t = await unwrap(
        id
          ? browserApi.GET('/ask/v1/threads/{thread_id}', { params: params() })
          : browserApi.GET('/ask/v1/threads/by-key', { params: { header: headers() } }),
      );
      error.hidden = true;
      node('[data-retry]').hidden = true;
      render(t);
      if (t.has_unseen_reply) {
        await unwrap(browserApi.POST('/ask/v1/threads/{thread_id}/seen', { params: params() }));
        document.dispatchEvent(new Event('ask:refresh-alerts'));
      }
    } catch (e) {
      showError(e);
    } finally {
      loading = false;
    }
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (writing || !reply.value.trim() || !id) return;
    writing = true;
    const button = node<HTMLButtonElement>('[data-reply-submit]');
    button.disabled = true;
    try {
      const t = await unwrap(
        browserApi.POST('/ask/v1/threads/{thread_id}/messages', {
          params: params(),
          body: { body: reply.value },
        }),
      );
      reply.value = '';
      render(t);
      error.hidden = true;
    } catch (e) {
      showError(e);
    } finally {
      writing = false;
      button.disabled = false;
    }
  });
  edit.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (writing || !thread) return;
    writing = true;
    try {
      const t = await unwrap(
        browserApi.PUT('/ask/v1/threads/{thread_id}', {
          params: params(),
          body: {
            body: node<HTMLTextAreaElement>('#edit-question').value,
            title: thread.title,
            topic_id: thread.topic?.id,
          },
        }),
      );
      render(t);
      error.hidden = true;
    } catch (e) {
      showError(e);
    } finally {
      writing = false;
    }
  });
  root.querySelectorAll('[data-copy-thread]').forEach((button) =>
    button.addEventListener('click', () => {
      if (key) {
        const input = node<HTMLInputElement>('[data-return-fallback]');
        input.hidden = false;
        input.value = returnLink(location.origin, key);
        void copyLink(input.value, input);
      }
    }),
  );
  node('[data-delete]').addEventListener('click', async () => {
    if (
      !id ||
      writing ||
      !confirm('Delete this thread and all its messages? This cannot be undone.')
    )
      return;
    writing = true;
    try {
      await unwrap(browserApi.DELETE('/ask/v1/threads/{thread_id}', { params: params() }));
      location.replace('/my');
    } catch (e) {
      showError(e);
      writing = false;
    }
  });
  node('[data-claim]').addEventListener('click', async () => {
    if (!id || writing) return;
    writing = true;
    try {
      await unwrap(browserApi.POST('/ask/v1/threads/{thread_id}/claim', { params: params() }));
      key = null;
      location.replace(`/t/${id}`);
    } catch (e) {
      showError(e);
      writing = false;
    }
  });
  node('[data-retry]').addEventListener('click', () => void load());
  node('[data-thread-sign-in]').addEventListener('click', openSignIn);
  document.addEventListener('ask:session', () => {
    node('[data-claim]').hidden = !key || !session().signedIn();
  });
  void load();
  const timer = setInterval(() => {
    if (!document.hidden) void load();
  }, 15000);
  window.addEventListener('pagehide', () => clearInterval(timer), { once: true });
}
