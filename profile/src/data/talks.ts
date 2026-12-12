import type { ContentLanguage } from '../i18n/routing';

export type Talk = {
  youtubeId: string;
  title: string;
  host: { name: string; show: string; href: string };
  date: string;
  minutes: number;
  /** Format and spoken language, shown above the title. */
  meta: Record<ContentLanguage, string>;
  summary: Record<ContentLanguage, string>;
  topics: readonly string[];
  poster: string;
  code?: string;
};

export const talks: readonly Talk[] = [
  {
    youtubeId: 'exUBtn1cTZk',
    title: 'Build your own MCP server',
    host: {
      name: 'Ahmed Elemam',
      show: 'Tech Podcast بالعربي',
      href: 'https://www.youtube.com/@ahmdelemam',
    },
    date: '2025-06-10',
    minutes: 82,
    meta: {
      en: 'Live stream · In Arabic',
      de: 'Livestream · Auf Arabisch',
      ar: 'بث مباشر · بالعربية',
    },
    summary: {
      en: 'A live build from an empty folder: an MCP server that gives an AI the context it needs, debugged step by step, then a LangGraph agent that discovers its tools through an MCP client and uses them in a real chat, with logs for every step.',
      de: 'Live gebaut, vom leeren Ordner an: ein MCP-Server, der einer KI den nötigen Kontext gibt, Schritt für Schritt im Debugger geprüft, dann ein LangGraph-Agent, der seine Tools über einen MCP-Client findet und in einem echten Chat nutzt, mit Logs für jeden Schritt.',
      ar: 'بناء مباشر من مجلد فارغ: خادم MCP يمنح الذكاء الاصطناعي السياق الذي يحتاجه، مع تتبّع أخطائه خطوة بخطوة، ثم وكيل LangGraph يكتشف أدواته عبر عميل MCP ويستخدمها في محادثة حقيقية، مع سجلّ لكل خطوة.',
    },
    topics: ['MCP', 'LangGraph', 'Agents', 'Live coding'],
    poster: '/images/talks/build-your-own-mcp-server.webp',
    code: 'https://github.com/elsayed85/how-to-build-your-own-mcp',
  },
];
