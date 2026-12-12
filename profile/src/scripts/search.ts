import { searchResultPath, type Language } from '../i18n/routing';
import { matchPosts, type PostSearchEntry } from '../lib/post-search';

type ResultData = {
  url: string;
  /** Pagefind's excerpt: encoded source text with its own mark elements. */
  excerpt: string;
  meta: { title?: string; type?: string; kind?: string; description?: string; label?: string };
  /** Set for posts, whose excerpt is plain text. */
  plain?: boolean;
};
type PagefindResult = { data: () => Promise<ResultData> };

type PagefindApi = {
  search: (
    query: string | null,
    options?: { filters?: { type: string } },
  ) => Promise<{ results: PagefindResult[] }>;
  debouncedSearch: (
    query: string,
    options?: { filters?: { type: string } },
    delay?: number,
  ) => Promise<{ results: PagefindResult[] } | null>;
  filters: () => Promise<{ type?: Record<string, number> }>;
};

const dialog = document.querySelector<HTMLDialogElement>('[data-search-dialog]');
const input = dialog?.querySelector<HTMLInputElement>('[data-search-input]');
const suggestions = dialog?.querySelector<HTMLElement>('[data-search-suggestions]');
const resultsWrap = dialog?.querySelector<HTMLElement>('[data-search-results-wrap]');
const resultsList = dialog?.querySelector<HTMLElement>('[data-search-results]');
const searchStatus = dialog?.querySelector<HTMLElement>('[data-search-status]');
const moreButton = dialog?.querySelector<HTMLButtonElement>('[data-search-more]');
const filterButtons = [
  ...(dialog?.querySelectorAll<HTMLButtonElement>('[data-search-filter]') ?? []),
];

if (dialog && input && suggestions && resultsWrap && resultsList && searchStatus && moreButton) {
  let pagefindPromise: Promise<PagefindApi> | undefined;
  let activeResults: PagefindResult[] = [];
  let visibleCount = 0;
  let searchSequence = 0;
  let previousFocus: HTMLElement | null = null;
  let activeCategory = 'all';
  const pageSize = 6;
  const categoryLabels = JSON.parse(dialog.dataset.categoryLabels ?? '{}') as Record<
    string,
    string
  >;
  const kindLabels = JSON.parse(dialog.dataset.kindLabels ?? '{}') as Record<string, string>;
  const postKindLabels = JSON.parse(dialog.dataset.postKindLabels ?? '{}') as Record<
    string,
    string
  >;
  const language = dialog.dataset.language as Language;
  let postsPromise: Promise<PostSearchEntry[]> | undefined;

  // Posts render on request, so Pagefind cannot index them; the server lists them instead (ADR 0014).
  const loadPosts = () => {
    postsPromise ??= fetch(dialog.dataset.postsUrl ?? '/search/posts.json')
      .then((response) => {
        if (!response.ok) throw new Error(`posts search ${response.status}`);
        return response.json() as Promise<PostSearchEntry[]>;
      })
      .catch(() => {
        postsPromise = undefined;
        return [];
      });
    return postsPromise;
  };

  const postResult = (post: PostSearchEntry): PagefindResult => ({
    data: async () => ({
      url: post.path,
      excerpt: post.description,
      plain: true,
      meta: {
        title: post.title,
        type: 'writing',
        kind: 'post',
        description: post.description,
        label: postKindLabels[post.kind],
      },
    }),
  });

  const loadPagefind = () => {
    const indexUrl = '/pagefind/pagefind.js';
    pagefindPromise ??= import(/* @vite-ignore */ indexUrl) as Promise<PagefindApi>;
    return pagefindPromise;
  };

  const openSearch = () => {
    if (dialog.open) {
      input.focus();
      return;
    }
    previousFocus = document.activeElement as HTMLElement;
    dialog.showModal();
    input.focus();
    const filters = loadPagefind()
      .then((pagefind) => pagefind.filters())
      .catch(() => {
        // Development mode has no generated static index; a build preview does.
        pagefindPromise = undefined;
        return {} as Awaited<ReturnType<PagefindApi['filters']>>;
      });
    void Promise.all([filters, loadPosts()]).then(([found, posts]) => {
      for (const button of filterButtons) {
        const type = button.dataset.searchFilter ?? '';
        if (type === 'all') continue;
        button.hidden = !found.type?.[type] && !(type === 'writing' && posts.length > 0);
      }
    });
  };

  document.querySelectorAll<HTMLButtonElement>('[data-search-open]').forEach((button) => {
    button.addEventListener('click', openSearch);
  });

  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openSearch();
    }
  });

  dialog.querySelector('[data-search-close]')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    dialog.close();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    searchSequence++;
    input.value = '';
    activeCategory = 'all';
    activeResults = [];
    visibleCount = 0;
    suggestions.hidden = false;
    resultsWrap.hidden = true;
    resultsList.replaceChildren();
    searchStatus.textContent = '';
    moreButton.hidden = true;
    moreButton.disabled = false;
    filterButtons.forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset.searchFilter === 'all')),
    );
    previousFocus?.focus();
    previousFocus = null;
  });

  const showNextPage = async () => {
    const sequence = searchSequence;
    moreButton.disabled = true;
    const batch = activeResults.slice(visibleCount, visibleCount + pageSize);
    const data = await Promise.all(batch.map((result) => result.data()));
    if (sequence !== searchSequence) return;
    for (const result of data) {
      const link = document.createElement('a');
      link.className = 'search-result';
      const type = result.meta.type ?? 'profile';
      const kind = result.meta.kind ?? type;
      const resultUrl = new URL(result.url, location.origin);
      if (resultUrl.origin === location.origin) {
        resultUrl.pathname = searchResultPath(resultUrl.pathname, language, kind);
      }
      link.href = resultUrl.href;
      const category = document.createElement('span');
      category.className = 'search-result-category';
      const icon = document.querySelector<HTMLTemplateElement>(`[data-search-icon="${kind}"]`);
      if (icon) category.append(icon.content.cloneNode(true));
      category.append(result.meta.label ?? kindLabels[kind] ?? categoryLabels[type] ?? 'Page');
      const title = document.createElement('strong');
      title.textContent = result.meta.title || result.url;
      const excerpt = document.createElement('span');
      if (result.plain || (!input.value.trim() && result.meta.description)) {
        excerpt.textContent = result.plain ? result.excerpt : (result.meta.description ?? '');
      } else {
        // Pagefind encodes source HTML and inserts only its own mark elements.
        excerpt.innerHTML = result.excerpt;
      }
      const arrow = document.createElement('b');
      arrow.textContent = '↗';
      arrow.setAttribute('aria-hidden', 'true');
      link.append(category, title, excerpt, arrow);
      resultsList.append(link);
    }
    visibleCount += batch.length;
    moreButton.disabled = false;
    moreButton.hidden = visibleCount >= activeResults.length;
  };

  const runSearch = async () => {
    const query = input.value.trim();
    const current = ++searchSequence;
    if (!query && activeCategory === 'all') {
      suggestions.hidden = false;
      resultsWrap.hidden = true;
      activeResults = [];
      resultsList.replaceChildren();
      return;
    }
    suggestions.hidden = true;
    resultsWrap.hidden = false;
    searchStatus.textContent = dialog.dataset.searching ?? '';
    resultsList.replaceChildren();
    moreButton.hidden = true;
    moreButton.disabled = false;
    const withPosts = activeCategory === 'all' || activeCategory === 'writing';
    const posts = withPosts ? loadPosts().then((entries) => matchPosts(entries, query)) : [];
    const pages = loadPagefind()
      .then(async (pagefind) => {
        const options = activeCategory === 'all' ? {} : { filters: { type: activeCategory } };
        const response = query
          ? await pagefind.debouncedSearch(query, options, 180)
          : await pagefind.search(null, options);
        // A newer keystroke superseded this one.
        return response ? response.results : undefined;
      })
      .catch(() => {
        pagefindPromise = undefined;
        return null;
      });
    const [postHits, pageHits] = await Promise.all([posts, pages]);
    if (current !== searchSequence || pageHits === undefined) return;
    if (pageHits === null && postHits.length === 0) {
      searchStatus.textContent = dialog.dataset.error ?? '';
      return;
    }
    activeResults = [...postHits.map(postResult), ...(pageHits ?? [])];
    visibleCount = 0;
    searchStatus.textContent = activeResults.length
      ? `${dialog.dataset.results} · ${activeResults.length}`
      : (dialog.dataset.noResults ?? '');
    if (activeResults.length) await showNextPage();
  };

  input.addEventListener('input', () => void runSearch());
  filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      activeCategory = button.dataset.searchFilter ?? 'all';
      filterButtons.forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
      void runSearch();
    });
  });
  moreButton.addEventListener('click', () => {
    void showNextPage().catch(() => {
      moreButton.hidden = true;
      searchStatus.textContent = dialog.dataset.error ?? '';
    });
  });
}
