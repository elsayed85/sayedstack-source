import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeStringify from 'rehype-stringify';
const renderer = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype)
  .use(rehypeSanitize, {
    ...defaultSchema,
    tagNames: defaultSchema.tagNames?.filter((t) => t !== 'img'),
  })
  .use(rehypeStringify);
export function renderMarkdown(source: string): string {
  return String(renderer.processSync(source));
}

/** Plain text for the answer wall, without formatting syntax or raw HTML. */
export function markdownExcerpt(source: string, limit = 280): string {
  type Node = { type: string; value?: string; children?: Node[] };
  const text = (node: Node): string => {
    if (node.type === 'html' || node.type === 'image') return '';
    if (node.value) return node.value;
    return (node.children ?? [])
      .map(text)
      .join(['root', 'paragraph', 'list', 'listItem', 'blockquote'].includes(node.type) ? ' ' : '');
  };
  const plain = text(renderer.parse(source)).replace(/\s+/g, ' ').trim();
  return plain.length > limit ? plain.slice(0, limit).trimEnd() + '…' : plain;
}
