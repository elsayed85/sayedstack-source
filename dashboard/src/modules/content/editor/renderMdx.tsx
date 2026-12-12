/**
 * A fast Markdown preview of an MDX body. Article components are not rendered (the site renders them); each
 * shows as a labelled box with its text inside. Expressions and ESM are dropped, never evaluated.
 */
import type { Element, ElementContent } from 'hast';
import { toJsxRuntime } from 'hast-util-to-jsx-runtime';
import type { MdxJsxFlowElement, MdxJsxTextElement } from 'mdast-util-mdx-jsx';
import type { ReactNode } from 'react';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import remarkRehype, { type Options as RehypeOptions } from 'remark-rehype';
import { unified } from 'unified';
import { isArticleComponent } from '../mdx/components';

type State = Parameters<NonNullable<NonNullable<RehypeOptions['handlers']>['mdxJsxFlowElement']>>[0];

/** Lowercase HTML a body may write (a subset of the site's `safeHtmlTags`). */
const SAFE_TAGS = new Set([
  'details',
  'summary',
  'kbd',
  'mark',
  'sub',
  'sup',
  'abbr',
  'br',
  'small',
  'figure',
  'figcaption',
  'dl',
  'dt',
  'dd',
]);
const LABEL_ATTRIBUTES = ['title', 'caption', 'label', 'quote', 'term', 'href', 'youtubeId', 'path'];

function stringAttribute(node: MdxJsxFlowElement | MdxJsxTextElement, name: string): string | null {
  for (const a of node.attributes) {
    if (a.type === 'mdxJsxAttribute' && a.name === name && typeof a.value === 'string') return a.value;
  }
  return null;
}

function component(state: State, node: MdxJsxFlowElement | MdxJsxTextElement, inline: boolean): Element {
  const name = node.name ?? 'Fragment';
  const children = state.all(node) as ElementContent[];
  if (SAFE_TAGS.has(name)) return { type: 'element', tagName: name, properties: {}, children };
  const known = isArticleComponent(name);
  const label = LABEL_ATTRIBUTES.map((a) => stringAttribute(node, a)).find(Boolean);
  const text = [name, known ? label : 'Not an article component'].filter(Boolean).join(' · ');
  return {
    type: 'element',
    tagName: inline ? 'span' : 'div',
    properties: {
      className: ['mdx-placeholder', known ? '' : 'mdx-unknown'],
      dataComponent: name,
      dataTestid: `mdx-${name}`,
    },
    children: [
      {
        type: 'element',
        tagName: 'span',
        properties: { className: ['mdx-label'] },
        children: [{ type: 'text', value: text }],
      },
      ...children,
    ],
  };
}

const processor = unified()
  .use(remarkParse)
  .use(remarkMdx)
  .use(remarkGfm)
  .use(remarkRehype, {
    handlers: {
      mdxJsxFlowElement: (state, node: MdxJsxFlowElement) => component(state, node, false),
      mdxJsxTextElement: (state, node: MdxJsxTextElement) => component(state, node, true),
      mdxFlowExpression: () => undefined,
      mdxTextExpression: () => undefined,
      mdxjsEsm: () => undefined,
    },
  });

export type PreviewResult = { node: ReactNode } | { error: { line?: number; message: string } };

export function renderPreview(mdx: string): PreviewResult {
  try {
    const tree = processor.runSync(processor.parse(mdx));
    return { node: toJsxRuntime(tree, { Fragment, jsx, jsxs }) };
  } catch (error) {
    const e = error as {
      line?: number;
      place?: { line?: number; start?: { line?: number } };
      reason?: string;
      message?: string;
    };
    const line = e.line ?? e.place?.start?.line ?? e.place?.line;
    return { error: { line: line ?? undefined, message: e.reason ?? e.message ?? String(error) } };
  }
}
