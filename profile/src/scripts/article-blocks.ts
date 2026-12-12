// Post bodies are rendered on the server and cached as HTML, so their blocks' client code lives here and
// loads only when the page has that block.
const blocks: [selector: string, load: () => Promise<unknown>][] = [
  ['[data-code-tabs]', () => import('./article-blocks/code-tabs')],
  ['[data-article-chart]', () => import('./article-blocks/chart')],
  ['[data-article-diagram]', () => import('./article-blocks/mermaid')],
  ['[data-video-embed]', () => import('./article-blocks/video')],
];

for (const [selector, load] of blocks) {
  if (document.querySelector(selector)) void load();
}
