import { session } from '../lib/auth';
import { browserApi } from '../lib/ask/browser';
import { unwrap, problemMessage } from '../lib/ask/client';
const root = document.querySelector('[data-my-page]');
if (root) {
  let cursor: string | undefined;
  let busy = false;
  const status = root.querySelector<HTMLElement>('[data-my-status]')!;
  const more = root.querySelector<HTMLButtonElement>('[data-my-more]')!;
  async function load(append = false) {
    if (busy) return;
    busy = true;
    more.disabled = true;
    try {
      await session().start();
      if (!session().signedIn()) {
        status.textContent = 'Sign in to see your threads.';
        return;
      }
      const result = await unwrap(
        browserApi.GET('/ask/v1/threads/mine', {
          params: { query: { cursor: append ? cursor : undefined, limit: 30 } },
        }),
      );
      const list = root!.querySelector('[data-my-list]')!;
      if (!append) list.replaceChildren();
      for (const t of result.items) {
        const link = document.createElement('a');
        link.href = `/t/${t.id}`;
        link.className = 'my-thread';
        const title = document.createElement('strong');
        title.dir = 'auto';
        title.textContent = t.title || t.messages[0]?.body.slice(0, 100) || 'Conversation';
        const meta = document.createElement('small');
        meta.textContent = `${t.work ? 'Work' : t.kind === 'question' ? 'Question' : 'Conversation'} · ${t.status.replaceAll('_', ' ')}`;
        link.append(title, meta);
        if (t.has_unseen_reply) {
          const dot = document.createElement('span');
          dot.className = 'alert-dot';
          dot.setAttribute('aria-label', 'New reply');
          link.append(dot);
        }
        list.append(link);
      }
      status.textContent = list.children.length
        ? ''
        : 'No threads yet. Start a question or conversation to find it here.';
      cursor = result.next_cursor ?? undefined;
      more.hidden = !cursor;
    } catch (e) {
      status.textContent = problemMessage(e);
    } finally {
      busy = false;
      more.disabled = false;
    }
  }
  more.addEventListener('click', () => void load(true));
  void load();
}
