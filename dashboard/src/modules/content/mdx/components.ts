/**
 * The article components a post body may use: the site's list (profile/src/lib/mdx/components.ts), which
 * Content checks on save. Keep in step with both.
 */
export const ARTICLE_COMPONENTS = [
  'Accordion',
  'Callout',
  'Chart',
  'CodeTabs',
  'Comparison',
  'DefinitionList',
  'Equation',
  'Figure',
  'GitHubCode',
  'IconCard',
  'InlineMath',
  'KeyTakeaways',
  'LinkCard',
  'MermaidDiagram',
  'MetricGrid',
  'PullQuote',
  'Sources',
  'Steps',
  'VideoEmbed',
] as const;

export type ArticleComponentName = (typeof ARTICLE_COMPONENTS)[number];

const names = new Set<string>(ARTICLE_COMPONENTS);
export const isArticleComponent = (name: string): name is ArticleComponentName => names.has(name);
