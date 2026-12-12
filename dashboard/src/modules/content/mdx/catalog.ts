/**
 * What the insert menu offers: each article component with a short snippet adapted from the site's writing
 * guide (profile/docs/WRITING.md). Snippets use CodeMirror's syntax: `${1:text}` is a tab stop holding
 * "text", reached in number order with Tab.
 */
import type { ArticleComponentName } from './components';

export type CatalogGroup = 'Text' | 'Structure' | 'Code' | 'Media' | 'Data' | 'Links';

export type CatalogEntry = {
  name: ArticleComponentName;
  label: string;
  description: string;
  group: CatalogGroup;
  keywords?: string[];
  snippet: string;
};

const lines = (...parts: string[]) => parts.join('\n');

export const catalog: CatalogEntry[] = [
  {
    name: 'Callout',
    label: 'Callout',
    description: 'A note, tip or warning that deserves emphasis.',
    group: 'Text',
    keywords: ['note', 'tip', 'warning', 'admonition'],
    snippet: lines('<Callout tone="${1:note}" title="${2:Title}">', '  ${3:Text}', '</Callout>'),
  },
  {
    name: 'KeyTakeaways',
    label: 'Key takeaways',
    description: 'The conclusions, near the start of a long article.',
    group: 'Text',
    keywords: ['summary', 'tldr'],
    snippet: lines(
      '<KeyTakeaways',
      '  title="${1:Key takeaways}"',
      "  items={['${2:First point}', '${3:Second point}']}",
      '/>',
    ),
  },
  {
    name: 'PullQuote',
    label: 'Pull quote',
    description: 'A short statement or an attributed quotation.',
    group: 'Text',
    keywords: ['quote'],
    snippet: '<PullQuote quote="${1:Quote}" attribution="${2:Who said it}" />',
  },
  {
    name: 'DefinitionList',
    label: 'Definitions',
    description: 'Introduces unfamiliar terms.',
    group: 'Text',
    keywords: ['glossary', 'terms'],
    snippet: lines(
      '<DefinitionList',
      '  title="${1:Terms}"',
      "  entries={[{ term: '${2:Term}', definition: '${3:What it means.}' }]}",
      '/>',
    ),
  },
  {
    name: 'Steps',
    label: 'Steps',
    description: 'A numbered process.',
    group: 'Structure',
    keywords: ['process', 'how to', 'list'],
    snippet: lines(
      '<Steps',
      '  items={[',
      "    { title: '${1:First step}', description: '${2:What happens.}' },",
      "    { title: '${3:Second step}', description: '${4:What happens next.}' },",
      '  ]}',
      '/>',
    ),
  },
  {
    name: 'Accordion',
    label: 'Accordion',
    description: 'Secondary detail the reader can open when needed.',
    group: 'Structure',
    keywords: ['details', 'collapse', 'expand'],
    snippet: lines('<Accordion title="${1:Implementation notes}">', '  ${2:Text}', '</Accordion>'),
  },
  {
    name: 'Comparison',
    label: 'Comparison table',
    description: 'Options side by side; every row has one cell per column.',
    group: 'Structure',
    keywords: ['table', 'versus', 'vs'],
    snippet: lines(
      '<Comparison',
      '  caption="${1:What is compared}"',
      "  columns={['${2:Option}', '${3:Best for}', '${4:Watch out for}']}",
      "  rows={[['${5:A}', '${6:…}', '${7:…}']]}",
      '/>',
    ),
  },
  {
    name: 'IconCard',
    label: 'Icon card',
    description: 'A technology or concept with its icon (ph: or simple-icons:).',
    group: 'Structure',
    keywords: ['icon', 'logo', 'brand'],
    snippet: lines(
      '<IconCard',
      '  icon="${1:ph:lightning}"',
      '  title="${2:Title}"',
      '  description="${3:Why it matters here.}"',
      '  tone="${4:blue}"',
      '/>',
    ),
  },
  {
    name: 'CodeTabs',
    label: 'Code tabs',
    description: 'Two or more snippets in tabs.',
    group: 'Code',
    keywords: ['tabs', 'languages'],
    snippet: lines(
      '<CodeTabs',
      '  id="${1:example}"',
      '  label="${2:Examples}"',
      '  snippets={[',
      "    { label: 'TypeScript', language: 'ts', code: `${3:const a = 1;}` },",
      "    { label: 'Python', language: 'python', code: `${4:a = 1}` },",
      '  ]}',
      '/>',
    ),
  },
  {
    name: 'GitHubCode',
    label: 'GitHub code',
    description: 'Up to 200 lines from a public file at a pinned commit.',
    group: 'Code',
    keywords: ['github', 'source', 'excerpt'],
    snippet: lines(
      '<GitHubCode',
      '  owner="${1:owner}"',
      '  repo="${2:repo}"',
      '  commit="${3:40-character commit hash}"',
      '  path="${4:src/file.ts}"',
      '  language="${5:ts}"',
      '  startLine={${6:1}}',
      '  endLine={${7:20}}',
      '  title="${8:What this shows}"',
      '  fallbackCode={`${9:paste the lines here}`}',
      '/>',
    ),
  },
  {
    name: 'MermaidDiagram',
    label: 'Mermaid diagram',
    description: 'A flowchart, sequence or state diagram.',
    group: 'Code',
    keywords: ['diagram', 'flowchart', 'sequence'],
    snippet: lines(
      '<MermaidDiagram',
      '  title="${1:Title}"',
      '  caption="${2:What it shows.}"',
      '  definition={`flowchart LR',
      '    ${3:A[Start] --> B[End]}`}',
      '/>',
    ),
  },
  {
    name: 'Equation',
    label: 'Equation',
    description: 'A displayed formula (KaTeX).',
    group: 'Code',
    keywords: ['math', 'latex', 'formula'],
    snippet: '<Equation latex={String.raw`${1:a^2 + b^2 = c^2}`} caption="${2:What it means.}" />',
  },
  {
    name: 'InlineMath',
    label: 'Inline math',
    description: 'A short formula inside a sentence.',
    group: 'Code',
    keywords: ['math', 'latex'],
    snippet: '<InlineMath latex={String.raw`${1:p \\geq 0.8}`} />',
  },
  {
    name: 'Figure',
    label: 'Figure',
    description: 'An image with alt text and a caption. Paste or drop an image to upload one.',
    group: 'Media',
    keywords: ['image', 'picture', 'screenshot'],
    snippet: '<Figure src="${1:/images/blog/…}" alt="${2:Describe the image}" caption="${3}" />',
  },
  {
    name: 'VideoEmbed',
    label: 'YouTube video',
    description: 'Loads only after the reader clicks play. Takes the video id, not the URL.',
    group: 'Media',
    keywords: ['youtube', 'video'],
    snippet: '<VideoEmbed youtubeId="${1:video id}" title="${2:Title}" caption="${3}" />',
  },
  {
    name: 'Chart',
    label: 'Chart',
    description: 'Bar, line or doughnut chart of real measurements.',
    group: 'Data',
    keywords: ['graph', 'plot', 'bar', 'line'],
    snippet: lines(
      '<Chart',
      '  type="${1:bar}"',
      '  title="${2:Title with the unit}"',
      "  labels={['${3:A}', '${4:B}']}",
      "  series={[{ label: '${5:Series}', data: [${6:1}, ${7:2}] }]}",
      '/>',
    ),
  },
  {
    name: 'MetricGrid',
    label: 'Metrics',
    description: 'One to four real measurements.',
    group: 'Data',
    keywords: ['numbers', 'stats', 'kpi'],
    snippet: "<MetricGrid items={[{ value: '${1:42}', label: '${2:What was measured}' }]} />",
  },
  {
    name: 'LinkCard',
    label: 'Link card',
    description: 'A GitHub, LinkedIn, YouTube or website link with a description.',
    group: 'Links',
    keywords: ['link', 'github', 'linkedin', 'youtube'],
    snippet: lines(
      '<LinkCard',
      '  kind="${1:website}"',
      '  href="${2:https://}"',
      '  title="${3:Title}"',
      '  description="${4:Why to open it.}"',
      '/>',
    ),
  },
  {
    name: 'Sources',
    label: 'Sources',
    description: 'References that should be easy to check.',
    group: 'Links',
    keywords: ['references', 'citations', 'bibliography'],
    snippet: lines(
      '<Sources',
      '  title="${1:Sources}"',
      "  items={[{ title: '${2:Title}', url: '${3:https://}' }]}",
      '/>',
    ),
  },
];

export function catalogEntry(name: ArticleComponentName): CatalogEntry {
  const entry = catalog.find((c) => c.name === name);
  if (!entry) throw new Error(`No catalog entry for ${name}`);
  return entry;
}
