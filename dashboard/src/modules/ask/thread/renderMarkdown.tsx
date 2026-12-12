import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import { toJsxRuntime } from 'hast-util-to-jsx-runtime';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import type { ComponentProps } from 'react';
import type { Root, RootContent } from 'mdast';

const parser = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(() => (tree: Root) => {
    const walk = (node: Root | RootContent) => {
      if (node.type === 'html') Object.assign(node, { type: 'text' });
      if ('children' in node) node.children.forEach(walk);
    };
    walk(tree);
  })
  .use(remarkRehype);
export function renderMarkdown(source: string) {
  const tree = parser.runSync(parser.parse(source));
  return toJsxRuntime(tree, {
    Fragment,
    jsx,
    jsxs,
    components: {
      a: ({ children, ...props }: ComponentProps<'a'>) => (
        <a {...props} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      ),
    },
  });
}
