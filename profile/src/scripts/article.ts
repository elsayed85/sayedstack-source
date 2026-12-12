const progress = document.querySelector<HTMLElement>('.article-progress');
const article = document.querySelector<HTMLElement>('#article-content');

if (progress && article) {
  const progressElement = progress;
  const articleElement = article;
  const links = [...document.querySelectorAll<HTMLAnchorElement>('.article-toc a')];
  const headings = links
    .map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1))))
    .filter((heading): heading is HTMLElement => Boolean(heading));

  function updateArticlePosition() {
    const start = articleElement.getBoundingClientRect().top + window.scrollY;
    const end = articleElement.getBoundingClientRect().bottom + window.scrollY - window.innerHeight;
    const percent =
      end <= start
        ? 100
        : Math.max(0, Math.min(100, ((window.scrollY - start) / (end - start)) * 100));
    progressElement.style.setProperty('--article-progress', `${percent}%`);
    progressElement.setAttribute('aria-valuenow', String(Math.round(percent)));

    let current = headings[0];
    for (const heading of headings) {
      if (heading.getBoundingClientRect().top > 150) break;
      current = heading;
    }
    links.forEach((link) => {
      if (current && decodeURIComponent(link.hash.slice(1)) === current.id)
        link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  let scrollQueued = false;
  window.addEventListener(
    'scroll',
    () => {
      if (scrollQueued) return;
      scrollQueued = true;
      requestAnimationFrame(() => {
        updateArticlePosition();
        scrollQueued = false;
      });
    },
    { passive: true },
  );
  window.addEventListener('resize', updateArticlePosition);
  updateArticlePosition();
}

const toc = document.querySelector<HTMLDetailsElement>('.article-toc details');
if (toc) {
  const compact = window.matchMedia('(max-width: 900px)');
  const updateToc = () => {
    toc.open = !compact.matches;
  };
  compact.addEventListener('change', updateToc);
  updateToc();
}

const copyButton = document.querySelector<HTMLButtonElement>('[data-copy-article]');
const nativeShareButton = document.querySelector<HTMLButtonElement>('[data-native-share]');
const linkedInShareButton = document.querySelector<HTMLButtonElement>('[data-linkedin-share]');
const actionStatus = document.querySelector<HTMLElement>('[data-article-action-status]');
const shareUrl =
  document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ??
  new URL(window.location.pathname, window.location.origin).toString();

linkedInShareButton?.addEventListener('click', () => {
  const url = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
});

if (copyButton) {
  copyButton.addEventListener('click', async () => {
    const label = copyButton.querySelector('span');
    try {
      await navigator.clipboard.writeText(shareUrl);
      if (label) label.textContent = copyButton.dataset.copiedLabel ?? 'Copied';
      if (actionStatus) actionStatus.textContent = copyButton.dataset.copiedLabel ?? 'Copied';
      window.setTimeout(() => {
        if (label) label.textContent = copyButton.dataset.copyLabel ?? 'Copy link';
      }, 2500);
    } catch {
      if (actionStatus)
        actionStatus.textContent = copyButton.dataset.errorLabel ?? 'Could not copy link';
    }
  });
}

if (nativeShareButton && navigator.share) {
  nativeShareButton.hidden = false;
  nativeShareButton.addEventListener('click', async () => {
    try {
      await navigator.share({ title: document.title, url: shareUrl });
    } catch {
      // Closing the system share sheet is a normal reader action.
    }
  });
}

const lightbox = document.querySelector<HTMLDialogElement>('.article-lightbox');
if (lightbox && typeof lightbox.showModal === 'function') {
  document.querySelectorAll<HTMLAnchorElement>('[data-figure-link]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const source = link.querySelector('img');
      const enlarged = lightbox.querySelector('img');
      if (!source || !enlarged) return;
      enlarged.src = link.href;
      enlarged.alt = source.alt;
      lightbox.showModal();
    });
  });
  lightbox
    .querySelector<HTMLButtonElement>('[data-close-lightbox]')
    ?.addEventListener('click', () => lightbox.close());
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) lightbox.close();
  });
}
