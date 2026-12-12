// Client behaviour for MermaidDiagram blocks in post bodies; loaded by ../article-blocks.ts.
const figures = document.querySelectorAll<HTMLElement>('[data-article-diagram]');
let mermaidPromise: Promise<typeof import('mermaid')> | undefined;
let diagramIndex = 0;

async function draw(figure: HTMLElement) {
  const source = figure.querySelector<HTMLElement>('.article-diagram-source code')?.textContent;
  const canvas = figure.querySelector<HTMLElement>('[data-diagram-canvas]');
  if (!source || !canvas) return;
  try {
    mermaidPromise ??= import('mermaid');
    const { default: mermaid } = await mermaidPromise;
    const brandStyles = getComputedStyle(document.documentElement);
    const color = (name: string) => brandStyles.getPropertyValue(`--${name}`).trim();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      fontFamily: brandStyles.getPropertyValue('--font-sans').trim(),
      themeVariables: {
        primaryColor: color('yellow'),
        primaryTextColor: color('ink'),
        primaryBorderColor: color('ink'),
        lineColor: color('ink'),
        secondaryColor: color('mint'),
        tertiaryColor: color('lilac'),
      },
    });
    const { svg } = await mermaid.render(`article-diagram-${++diagramIndex}`, source);
    canvas.innerHTML = svg;
    canvas
      .querySelector('svg')
      ?.setAttribute(
        'aria-label',
        figure.querySelector('figcaption strong')?.textContent ?? 'Diagram',
      );
    canvas.hidden = false;
  } catch {
    canvas.hidden = true;
    const error = figure.querySelector<HTMLElement>('[data-diagram-error]');
    if (error) error.hidden = false;
    const details = figure.querySelector<HTMLDetailsElement>('.article-diagram-source');
    if (details) details.open = true;
  }
}

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        void draw(entry.target as HTMLElement);
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: '180px' },
  );
  figures.forEach((figure) => observer.observe(figure));
} else {
  figures.forEach((figure) => void draw(figure));
}

export {};
