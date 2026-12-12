/**
 * Fixture content for development and tests: every kind, topics, a series, translations and SEO fields.
 * Sample copy only; it is served by the fixture Content API (`server.ts`), never in production.
 */
import { readFileSync } from 'node:fs';

type Lang = 'en' | 'de' | 'ar';
type Kind = 'article' | 'note' | 'snippet' | 'talk' | 'link';

export type FixturePost = {
  id: string;
  kind: Kind;
  lang: Lang;
  slug: string;
  translationKey?: string;
  title: string;
  description: string;
  body: string;
  tags?: string[];
  topics: string[];
  series?: { slug: string; position: number };
  cover?: { url: string; alt: string; credit?: string; caption?: string };
  seo?: {
    title?: string;
    description?: string;
    socialImageUrl?: string;
    socialImageAlt?: string;
    canonicalUrl?: string;
    noindex?: boolean;
  };
  details?: {
    externalUrl?: string;
    eventName?: string;
    eventDate?: string;
    slidesUrl?: string;
    videoUrl?: string;
  };
  readingMinutes: number;
  publishedAt: string;
  updatedAt?: string;
};

export type FixtureTerm = {
  slug: string;
  names: Record<Lang, { name: string; description: string }>;
};

const toolkit = readFileSync(new URL('./bodies/toolkit.mdx', import.meta.url), 'utf8');

export const topics: FixtureTerm[] = [
  {
    slug: 'ai-agents',
    names: {
      en: { name: 'AI agents', description: 'Building and running agents that use tools.' },
      de: { name: 'KI-Agenten', description: 'Agenten mit Werkzeugen bauen und betreiben.' },
      ar: { name: 'وكلاء الذكاء الاصطناعي', description: 'بناء الوكلاء الذين يستخدمون الأدوات.' },
    },
  },
  {
    slug: 'evaluation',
    names: {
      en: { name: 'Evaluation', description: 'Measuring whether AI systems do the job.' },
      de: { name: 'Evaluierung', description: 'Messen, ob KI-Systeme ihre Aufgabe erfüllen.' },
      ar: { name: 'التقييم', description: 'قياس ما إذا كانت الأنظمة تؤدي عملها.' },
    },
  },
  {
    slug: 'backend',
    names: {
      en: { name: 'Backend', description: 'Services, data and the code between them.' },
      de: { name: 'Backend', description: 'Dienste, Daten und der Code dazwischen.' },
      ar: { name: 'الواجهة الخلفية', description: 'الخدمات والبيانات والشيفرة بينها.' },
    },
  },
];

export const series: FixtureTerm[] = [
  {
    slug: 'agents-in-production',
    names: {
      en: { name: 'Agents in production', description: 'From the first tool call to monitoring.' },
      de: {
        name: 'Agenten in Produktion',
        description: 'Vom ersten Tool-Aufruf bis zum Monitoring.',
      },
      ar: { name: 'الوكلاء في بيئة الإنتاج', description: 'من أول استدعاء أداة حتى المراقبة.' },
    },
  },
];

export const posts: FixturePost[] = [
  {
    id: '0193a000-0000-7000-8000-000000000001',
    kind: 'article',
    lang: 'en',
    slug: 'agent-boundaries',
    translationKey: 'agent-boundaries',
    title: 'Fixture: tool boundaries for agents',
    description: 'A fixture article that uses every article component.',
    body: toolkit,
    tags: ['AI agents', 'Safety'],
    topics: ['ai-agents', 'evaluation'],
    series: { slug: 'agents-in-production', position: 1 },
    cover: {
      url: '/images/blog/agent-boundaries.png',
      alt: 'Illustration of an agent inside a fenced area.',
      credit: 'Fixture credit',
    },
    seo: {
      title: 'Fixture SEO title for tool boundaries',
      description: 'Fixture SEO description for the tool boundaries article.',
      socialImageUrl: '/images/blog/agent-boundaries.png',
      socialImageAlt: 'Fixture social image alt text.',
    },
    readingMinutes: 6,
    publishedAt: '2026-11-20T09:00:00Z',
    updatedAt: '2026-11-28T09:00:00Z',
  },
  {
    id: '0193a000-0000-7000-8000-000000000002',
    kind: 'article',
    lang: 'en',
    slug: 'evaluating-agents',
    title: 'Fixture: evaluating agents',
    description: 'The second part of the fixture series.',
    body: '## What to measure\n\nFixture text about measuring agents.\n\n## How to review\n\nMore fixture text.',
    tags: ['Evaluation'],
    topics: ['evaluation'],
    series: { slug: 'agents-in-production', position: 2 },
    readingMinutes: 3,
    publishedAt: '2026-11-25T09:00:00Z',
  },
  {
    id: '0193a000-0000-7000-8000-000000000003',
    kind: 'note',
    lang: 'en',
    slug: 'structured-outputs-note',
    title: 'Fixture: a note on structured outputs',
    description: 'A short fixture note.',
    body: 'Short fixture note with `inline code` and a [link](https://example.com).',
    topics: ['ai-agents'],
    readingMinutes: 1,
    publishedAt: '2026-11-26T09:00:00Z',
  },
  {
    id: '0193a000-0000-7000-8000-000000000004',
    kind: 'snippet',
    lang: 'en',
    slug: 'retry-with-jitter',
    title: 'Fixture: retry with jitter',
    description: 'A fixture snippet.',
    body: '```ts title="retry.ts"\nconst delay = base * 2 ** attempt * Math.random();\n```',
    tags: ['TypeScript'],
    topics: ['backend'],
    readingMinutes: 1,
    publishedAt: '2026-11-27T09:00:00Z',
  },
  {
    id: '0193a000-0000-7000-8000-000000000005',
    kind: 'talk',
    lang: 'en',
    slug: 'fixture-talk',
    title: 'Fixture: a conference talk',
    description: 'A fixture talk with event details.',
    body: 'What the fixture talk covered.',
    topics: ['backend'],
    details: {
      eventName: 'Fixture Conf',
      eventDate: '2026-10-15',
      slidesUrl: 'https://example.com/slides',
      videoUrl: 'https://www.youtube.com/watch?v=naQsFiNxhf4',
    },
    readingMinutes: 1,
    publishedAt: '2026-10-16T09:00:00Z',
  },
  {
    id: '0193a000-0000-7000-8000-000000000006',
    kind: 'link',
    lang: 'en',
    slug: 'fixture-link',
    title: 'Fixture: an external link',
    description: 'A fixture link post.',
    body: 'Why this fixture link is worth reading.',
    topics: ['evaluation'],
    details: { externalUrl: 'https://example.com/article' },
    seo: { canonicalUrl: 'https://example.com/article', noindex: true },
    readingMinutes: 1,
    publishedAt: '2026-11-01T09:00:00Z',
  },
  {
    id: '0193a000-0000-7000-8000-000000000007',
    kind: 'article',
    lang: 'de',
    slug: 'agenten-grenzen',
    translationKey: 'agent-boundaries',
    title: 'Fixture: Grenzen für Agenten',
    description: 'Ein Fixture-Artikel auf Deutsch.',
    body: '## Einleitung\n\nFixture-Text auf Deutsch.\n\n<Callout title="Hinweis">Fixture-Hinweis.</Callout>',
    topics: ['ai-agents'],
    series: { slug: 'agents-in-production', position: 1 },
    readingMinutes: 2,
    publishedAt: '2026-11-21T09:00:00Z',
  },
  {
    id: '0193a000-0000-7000-8000-000000000008',
    kind: 'article',
    lang: 'ar',
    slug: 'agent-boundaries-ar',
    translationKey: 'agent-boundaries',
    title: 'نص تجريبي: حدود الوكلاء',
    description: 'مقال تجريبي باللغة العربية.',
    body: '## مقدمة\n\nنص تجريبي باللغة العربية.',
    topics: ['ai-agents'],
    readingMinutes: 2,
    publishedAt: '2026-11-22T09:00:00Z',
  },
];

export const author = { name: 'Elsayed Abdulrahman', login: 'elsayed85', picture: null };
