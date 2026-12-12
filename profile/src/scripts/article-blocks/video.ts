// Client behaviour for VideoEmbed blocks in post bodies; loaded by ../article-blocks.ts.
document.querySelectorAll<HTMLElement>('[data-video-embed]').forEach((figure) => {
  const button = figure.querySelector<HTMLButtonElement>('[data-load-video]');
  const frame = figure.querySelector<HTMLElement>('.article-video-frame');
  button?.addEventListener('click', () => {
    const id = figure.dataset.videoEmbed;
    if (!id || !frame) return;
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`;
    iframe.title = figure.querySelector('figcaption strong')?.textContent ?? 'Video';
    iframe.allow =
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.replaceChildren(iframe);
  });
});

export {};
