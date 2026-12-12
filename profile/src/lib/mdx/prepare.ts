/**
 * Turns a stored MDX body into a render tree the site can draw with its own components, without compiling or
 * evaluating anything from the body (ADR 0013, 0014).
 *
 * The body is parsed by satteri, the parser behind Astro's MDX, with the same features (GFM, smart
 * punctuation). The tree is then checked against the ADR 0011 rules; any problem refuses the whole body:
 * import/export, expressions that are not plain data, spread and event attributes, javascript:/vbscript:
 * URLs, unknown or member-expression components, and HTML tags outside the safe list. What passes becomes
 * HTML chunks (serialised by satteri), component nodes with literal props, and code nodes for Expressive Code.
 */
import GithubSlugger from 'github-slugger';
import { hastToHtml, mdxToHast } from 'satteri';
import { isArticleComponent, safeHtmlTags, type ArticleComponentName } from './components.ts';
import { literalStrings, NotLiteralError, parseLiteral, type LiteralValue } from './literal.ts';

export type RenderNode =
  | { type: 'html'; html: string }
  | {
      type: 'component';
      name: ArticleComponentName;
      props: Record<string, LiteralValue>;
      children: RenderNode[];
    }
  | { type: 'code'; code: string; lang: string; meta: string };

export type Heading = { depth: number; slug: string; text: string };
export type PreparedBody = { nodes: RenderNode[]; headings: Heading[] };

export class BodyRefusedError extends Error {
  name = 'BodyRefusedError';
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`The post body was refused: ${problems.join(' ')}`);
    this.problems = problems;
  }
}

// The subset of satteri's hast output this module reads.
type Position = { start: { line: number } };
type Properties = Record<string, unknown>;
type JsxAttribute =
  | { type: 'mdxJsxAttribute'; name: string; value?: string | { value: string } | null }
  | { type: 'mdxJsxExpressionAttribute'; value: string };
type SourceNode = {
  type: string;
  tagName?: string;
  name?: string | null;
  value?: string;
  properties?: Properties;
  attributes?: JsxAttribute[];
  children?: SourceNode[];
  data?: { lang?: string; meta?: string };
  position?: Position;
};

type Element = { type: 'element'; tagName: string; properties: Properties; children: CleanNode[] };
type CleanNode =
  | { type: 'text'; value: string }
  | Element
  | {
      type: 'component';
      name: ArticleComponentName;
      props: Record<string, LiteralValue>;
      children: CleanNode[];
    }
  | { type: 'code'; code: string; lang: string; meta: string };

const FEATURES = { gfm: true, smartPunctuation: true } as const;
const SCRIPT_TAGS = new Set(['script', 'style', 'iframe']);
const INVISIBLE = /[\u0000- \u007f]/g;
const DANGEROUS_SCHEME = /^(?:javascript|vbscript):/i;

export function isDangerousUrl(value: string): boolean {
  return DANGEROUS_SCHEME.test(value.replace(INVISIBLE, ''));
}

class Checker {
  readonly problems: { line: number; message: string }[] = [];

  problem(node: SourceNode, message: string): void {
    this.problems.push({ line: node.position?.start.line ?? 0, message });
  }

  children(nodes: SourceNode[] | undefined): CleanNode[] {
    return (nodes ?? []).flatMap((node) => this.node(node));
  }

  node(node: SourceNode): CleanNode[] {
    switch (node.type) {
      case 'text':
        return [{ type: 'text', value: node.value ?? '' }];
      case 'comment':
        return [];
      case 'element':
        return [this.element(node)];
      case 'mdxJsxFlowElement':
      case 'mdxJsxTextElement':
        return this.jsx(node);
      case 'mdxFlowExpression':
      case 'mdxTextExpression':
        return this.expression(node);
      case 'mdxjsEsm':
        this.problem(node, 'import/export is not allowed; the site provides the components.');
        return [];
      default:
        this.problem(node, `unsupported content (${node.type}).`);
        return [];
    }
  }

  /** An element the Markdown parser produced: trusted structure, but its URLs came from the author. */
  element(node: SourceNode): CleanNode {
    const tagName = node.tagName ?? 'div';
    const properties: Properties = { ...node.properties };
    for (const value of Object.values(properties)) {
      const strings = Array.isArray(value) ? value : [value];
      if (strings.some((item) => typeof item === 'string' && isDangerousUrl(item)))
        this.problem(node, 'javascript: links are refused.');
    }
    const [only] = node.children ?? [];
    if (tagName === 'pre' && node.children?.length === 1 && only?.tagName === 'code') {
      const code = (only.children ?? []).map((child) => child.value ?? '').join('');
      return {
        type: 'code',
        code: code.replace(/\n$/, ''),
        lang: only.data?.lang ?? '',
        meta: only.data?.meta ?? '',
      };
    }
    if (tagName === 'img') Object.assign(properties, { loading: 'lazy', decoding: 'async' });
    return { type: 'element', tagName, properties, children: this.children(node.children) };
  }

  jsx(node: SourceNode): CleanNode[] {
    const name = node.name;
    if (!name) return this.children(node.children); // <>...</>
    if (/[.:]/.test(name)) {
      this.problem(node, `<${name}> is not an allowed component or tag.`);
      return [];
    }
    const props = this.attributes(node);
    if (/^[A-Z]/.test(name)) {
      if (!isArticleComponent(name)) {
        this.problem(node, `<${name}> is not an article component.`);
        return [];
      }
      return [{ type: 'component', name, props, children: this.children(node.children) }];
    }
    const tag = name.toLowerCase();
    if (SCRIPT_TAGS.has(tag)) {
      this.problem(node, 'script, style and iframe tags are not allowed.');
      return [];
    }
    if (!safeHtmlTags.has(tag)) {
      this.problem(node, `<${name}> is not an allowed HTML tag.`);
      return [];
    }
    const properties: Properties = {};
    for (const [key, value] of Object.entries(props)) {
      if (value === null || value === false) continue;
      if (typeof value === 'object') {
        this.problem(node, `the ${key} attribute of <${name}> must be text.`);
        continue;
      }
      properties[key === 'class' ? 'className' : key] = value === true ? true : String(value);
    }
    if (tag === 'img') Object.assign(properties, { loading: 'lazy', decoding: 'async' });
    return [{ type: 'element', tagName: tag, properties, children: this.children(node.children) }];
  }

  attributes(node: SourceNode): Record<string, LiteralValue> {
    const props = Object.create(null) as Record<string, LiteralValue>;
    for (const attribute of node.attributes ?? []) {
      if (attribute.type !== 'mdxJsxAttribute') {
        this.problem(node, 'spread attributes ({...props}) are not allowed.');
        continue;
      }
      if (/^on/i.test(attribute.name)) {
        this.problem(node, `event attributes like ${attribute.name}= are refused.`);
        continue;
      }
      if (attribute.name === '__proto__') {
        this.problem(node, '__proto__ is not an attribute.');
        continue;
      }
      let value: LiteralValue | undefined;
      const raw = attribute.value;
      if (raw === null || raw === undefined) value = true;
      else if (typeof raw === 'string') value = raw;
      else value = this.literal(node, raw.value);
      if (value === undefined) continue;
      if (literalStrings(value).some(isDangerousUrl))
        this.problem(node, 'javascript: links are refused.');
      props[attribute.name] = value;
    }
    return props;
  }

  literal(node: SourceNode, source: string): LiteralValue | undefined {
    try {
      return parseLiteral(source);
    } catch (error) {
      if (!(error instanceof NotLiteralError)) throw error;
      this.problem(node, `{...} may hold only data: ${error.message}. Write \\{ for a brace.`);
      return undefined;
    }
  }

  expression(node: SourceNode): CleanNode[] {
    const value = this.literal(node, node.value ?? '');
    if (value === undefined || value === null || typeof value === 'boolean') return [];
    if (typeof value === 'string' || typeof value === 'number') {
      if (typeof value === 'string' && isDangerousUrl(value))
        this.problem(node, 'javascript: links are refused.');
      return [{ type: 'text', value: String(value) }];
    }
    this.problem(node, '{...} in text may show only a string or number, not structured data.');
    return [];
  }
}

function textOf(node: CleanNode): string {
  if (node.type === 'text') return node.value;
  if (node.type === 'element') return node.children.map(textOf).join('');
  return '';
}

function addHeadingIds(nodes: CleanNode[], slugger: GithubSlugger, headings: Heading[]): void {
  for (const node of nodes) {
    if (node.type === 'element') {
      const depth = /^h([1-6])$/.exec(node.tagName)?.[1];
      if (depth && node.properties.id === undefined) {
        const text = textOf(node).trim();
        const slug = slugger.slug(text);
        node.properties.id = slug;
        headings.push({ depth: Number(depth), slug, text });
      }
      addHeadingIds(node.children, slugger, headings);
    } else if (node.type === 'component') {
      addHeadingIds(node.children, slugger, headings);
    }
  }
}

const isStatic = (node: CleanNode): boolean =>
  node.type === 'text' || (node.type === 'element' && node.children.every(isStatic));

function toRenderNodes(nodes: CleanNode[]): RenderNode[] {
  const out: RenderNode[] = [];
  const pushHtml = (html: string) => {
    const last = out.at(-1);
    if (last?.type === 'html') last.html += html;
    else if (html) out.push({ type: 'html', html });
  };
  for (const node of nodes) {
    if (isStatic(node)) {
      pushHtml(hastToHtml(node as Parameters<typeof hastToHtml>[0]));
    } else if (node.type === 'element') {
      const close = `</${node.tagName}>`;
      const empty = hastToHtml({ ...node, children: [] } as Parameters<typeof hastToHtml>[0]);
      pushHtml(empty.slice(0, empty.length - close.length));
      for (const child of toRenderNodes(node.children)) {
        if (child.type === 'html') pushHtml(child.html);
        else out.push(child);
      }
      pushHtml(close);
    } else if (node.type === 'component') {
      out.push({ ...node, children: toRenderNodes(node.children) });
    } else if (node.type === 'code') {
      out.push(node);
    }
  }
  return out;
}

export function prepareBody(source: string): PreparedBody {
  let root: SourceNode;
  try {
    root = mdxToHast(source, { features: FEATURES }) as SourceNode;
  } catch (error) {
    throw new BodyRefusedError([
      `The body could not be parsed as MDX: ${error instanceof Error ? error.message : error}`,
    ]);
  }
  const checker = new Checker();
  const clean = checker.children(root.children);
  if (checker.problems.length) {
    throw new BodyRefusedError(
      checker.problems
        .sort((a, b) => a.line - b.line)
        .map(({ line, message }) => `Line ${line}: ${message}`),
    );
  }
  const headings: Heading[] = [];
  addHeadingIds(clean, new GithubSlugger(), headings);
  return { nodes: toRenderNodes(clean), headings };
}
