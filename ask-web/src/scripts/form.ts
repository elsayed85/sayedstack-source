import { session } from '../lib/auth';
import { browserApi } from '../lib/ask/browser';
import { unwrap, problemMessage, type CreateThread } from '../lib/ask/client';
import { returnLink } from '../lib/return-key';
import { copyLink } from './global';
const form = document.querySelector<HTMLFormElement>('[data-ask-form]');
if (form) {
  type Mode = 'public' | 'private' | 'work';
  let mode: Mode = 'public';
  let busy = false;
  const tabs = [...form.querySelectorAll<HTMLButtonElement>('[data-mode]')];
  const body = form.querySelector<HTMLTextAreaElement>('[data-question]')!;
  const submit = form.querySelector<HTMLButtonElement>('[data-submit]')!;
  const error = form.querySelector<HTMLElement>('[data-form-error]')!;
  const card = document.querySelector<HTMLElement>('[data-ask-card]')!;
  const copy = {
    public: {
      visibility: 'Public question. Anonymous by default. Published only after review.',
      label: 'Your question',
      placeholder: 'Something you’re curious about, stuck on, or thinking through…',
      hint: 'You’ll get a secret link to read the reply. No account needed.',
      submit: 'Send question',
      limit: 2000,
    },
    private: {
      visibility: 'Private conversation. Only you and Sayed can read it.',
      label: 'What would you like to talk about?',
      placeholder: 'A question you’d rather keep private, or a conversation you’d like to start…',
      hint: 'Continue the conversation through your secret return link. No account needed.',
      submit: 'Start conversation',
      limit: 4000,
    },
    work: {
      visibility: 'Private work conversation. Your details are never shown publicly.',
      label: 'Tell me about the opportunity',
      placeholder:
        'What’s the role or project? Share the context, what you need, and anything I should know…',
      hint: 'The thread is your main way to talk. Add contact details only if you prefer a reply elsewhere.',
      submit: 'Send work message',
      limit: 4000,
    },
  };
  function group(selector: string, visible: boolean) {
    const node = form!.querySelector<HTMLElement>(selector)!;
    node.hidden = !visible;
    node
      .querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select')
      .forEach((input) => (input.disabled = !visible));
  }
  function count() {
    const max = copy[mode].limit;
    const node = form!.querySelector('[data-count]')!;
    node.textContent = `${body.value.length.toLocaleString()} / ${max.toLocaleString()}`;
    node.classList.toggle('over', body.value.length > max);
    body.setCustomValidity(
      body.value.length > max
        ? 'Your draft is kept. Shorten it or switch back to the previous mode.'
        : '',
    );
  }
  function setMode(next: Mode, focus = false) {
    mode = next;
    card.dataset.mode = mode;
    const c = copy[mode];
    tabs.forEach((tab) => {
      const selected = tab.dataset.mode === mode;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focus) tab.focus();
    });
    form!.querySelector('[data-visibility]')!.textContent = c.visibility;
    form!.querySelector('[data-question-label]')!.textContent = c.label;
    form!.querySelector('[data-submit-label]')!.textContent = c.submit;
    form!.querySelector('[data-hint]')!.textContent = session().signedIn()
      ? 'Your thread will be saved in My threads.'
      : c.hint;
    form!.querySelector('#ask-panel')!.setAttribute('aria-labelledby', `mode-${mode}`);
    body.placeholder = c.placeholder;
    body.maxLength = c.limit;
    group('[data-work-purpose]', mode === 'work');
    group('[data-work-fields]', mode === 'work');
    group('[data-private-extras]', mode === 'private');
    group('[data-public-extras]', mode === 'public');
    group('[data-public-identity]', mode === 'public' && session().signedIn());
    count();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      if (!busy) setMode(tab.dataset.mode as Mode);
    });
    tab.addEventListener('keydown', (event) => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;
      if (next !== undefined && !busy) {
        event.preventDefault();
        setMode(tabs[next].dataset.mode as Mode, true);
      }
    });
  });
  body.addEventListener('input', count);
  const hash = location.hash.slice(1);
  setMode(hash === 'private' ? 'private' : (form.dataset.initialMode as Mode) || 'public');
  try {
    const stored = sessionStorage.getItem('ask:form-draft');
    if (stored) {
      sessionStorage.removeItem('ask:form-draft');
      const draft = JSON.parse(stored) as { mode: Mode; fields: Record<string, string> };
      for (const [name, value] of Object.entries(draft.fields)) {
        const input = form.elements.namedItem(name);
        if (
          input instanceof HTMLInputElement ||
          input instanceof HTMLTextAreaElement ||
          input instanceof HTMLSelectElement
        )
          input.value = value;
      }
      if (copy[draft.mode]) setMode(draft.mode);
    }
  } catch {}
  document.addEventListener('ask:session', () => {
    if (!busy) setMode(mode);
  });
  document.addEventListener('ask:before-sign-in', () => {
    if (body.value)
      try {
        sessionStorage.setItem(
          'ask:form-draft',
          JSON.stringify({ mode, fields: Object.fromEntries(new FormData(form)) }),
        );
      } catch {}
  });
  submit.disabled = false;
  let secretLink = '';
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    body.setCustomValidity(
      !body.value.trim()
        ? 'Write a message before sending.'
        : body.value.length > copy[mode].limit
          ? 'Your draft is kept. Shorten it or switch back to the previous mode.'
          : '',
    );
    if (!form.reportValidity()) return;
    const fields = new FormData(form);
    const text = (name: string) => String(fields.get(name) ?? '').trim() || null;
    const payload: CreateThread = {
      kind: mode === 'public' ? 'question' : 'conversation',
      body: body.value,
      website: text('website'),
      show_identity: false,
    };
    if (mode === 'public') {
      payload.title = text('title');
      payload.topic_id = text('topic_id');
      payload.show_identity = fields.has('show_identity');
      if (form.dataset.followsId) payload.follows_id = form.dataset.followsId;
    }
    if (mode === 'private') payload.nickname = text('nickname');
    if (mode === 'work')
      payload.work = {
        purpose: String(fields.get('purpose')),
        name: text('work_name'),
        company: text('company'),
        link: text('link'),
        contact: text('contact'),
      };
    busy = true;
    submit.disabled = true;
    submit.querySelector('span')!.textContent = 'Sending…';
    error.hidden = true;
    try {
      const result = await unwrap(browserApi.POST('/ask/v1/threads', { body: payload }));
      form.hidden = true;
      const success = card.querySelector<HTMLElement>('[data-confirmation]')!;
      success.hidden = false;
      success.querySelector('[data-success-title]')!.textContent =
        mode === 'public' ? 'Your question has a home.' : 'Your conversation starts here.';
      success.querySelector('[data-success-next]')!.textContent =
        mode === 'public'
          ? 'Your question is waiting for review. It may be published when Sayed accepts or answers it.'
          : 'Only you and Sayed can read this conversation. You can continue it through your thread.';
      const anon = success.querySelector<HTMLElement>('[data-anonymous-return]')!;
      const copy = success.querySelector<HTMLElement>('[data-copy-return]')!;
      if (result.return_key) {
        secretLink = returnLink(location.origin, result.return_key);
        success.querySelector<HTMLInputElement>('[data-return-link]')!.value = secretLink;
        success.querySelector<HTMLAnchorElement>('[data-open-thread]')!.href = secretLink;
      } else {
        anon.hidden = true;
        copy.hidden = true;
        success.querySelector<HTMLAnchorElement>('[data-open-thread]')!.href =
          `/t/${result.thread.id}`;
      }
      body.value = '';
      success.focus();
    } catch (e) {
      error.textContent = problemMessage(e);
      error.hidden = false;
      busy = false;
      submit.disabled = false;
      submit.querySelector('span')!.textContent = copy[mode].submit;
    }
  });
  card
    .querySelector('[data-copy-return]')
    ?.addEventListener(
      'click',
      () => void copyLink(secretLink, card.querySelector<HTMLInputElement>('[data-return-link]')!),
    );
}
