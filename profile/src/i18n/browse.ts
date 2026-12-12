import type { Language } from './routing';

type Kind = 'article' | 'note' | 'snippet' | 'talk' | 'link';
type KindText = { one: string; many: string; meta: string };
/** Plural forms by `Intl.PluralRules` category; `other` is required. `#` becomes the number. */
export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

export type BrowseCopy = {
  kinds: Record<Kind, KindText>;
  all: string;
  browse: string;
  posts: PluralForms;
  parts: PluralForms;
  topics: { title: string; eyebrow: string; meta: string; intro: string; empty: string };
  series: { title: string; eyebrow: string; meta: string; intro: string; empty: string };
  topicEyebrow: string;
  seriesEyebrow: string;
  /** {position}, {total} and {name} are replaced. */
  partOf: string;
  previousPart: string;
  nextPart: string;
  newer: string;
  older: string;
  /** {page} and {total} are replaced. */
  pageOf: string;
  /** On a card for a post shown in English because the reader's language has no version (ADR 0015). */
  inEnglish: string;
  /** Above such a post. */
  fallbackNotice: string;
  emptyTitle: string;
  emptyBody: string;
  event: string;
  slides: string;
  video: string;
  original: string;
  topicsLabel: string;
};

const en: BrowseCopy = {
  kinds: {
    article: {
      one: 'Article',
      many: 'Articles',
      meta: 'Longer articles by Elsayed Abdulrahman on AI agents, backend engineering and evaluation.',
    },
    note: {
      one: 'Note',
      many: 'Notes',
      meta: 'Short notes by Elsayed Abdulrahman: things learned while building AI agents and backends.',
    },
    snippet: {
      one: 'Snippet',
      many: 'Snippets',
      meta: 'Code snippets by Elsayed Abdulrahman, each with a short explanation.',
    },
    talk: {
      one: 'Talk',
      many: 'Talks',
      meta: 'Talks by Elsayed Abdulrahman, with slides and recordings where available.',
    },
    link: {
      one: 'Link',
      many: 'Links',
      meta: 'Links worth reading, with notes by Elsayed Abdulrahman.',
    },
  },
  all: 'Everything',
  browse: 'Browse the blog',
  posts: { one: '# post', other: '# posts' },
  parts: { one: '# part', other: '# parts' },
  topics: {
    title: 'Topics',
    eyebrow: 'Browse',
    meta: 'Every topic Elsayed Abdulrahman writes about, from AI agents to backend engineering.',
    intro: 'Pick a subject to see everything written about it.',
    empty: 'No topics yet.',
  },
  series: {
    title: 'Series',
    eyebrow: 'Browse',
    meta: 'Multi-part series by Elsayed Abdulrahman, best read in order.',
    intro: 'Longer subjects split into parts. Read them in order.',
    empty: 'No series yet.',
  },
  topicEyebrow: 'Topic',
  seriesEyebrow: 'Series',
  partOf: 'Part {position} of {total} in {name}',
  previousPart: 'Previous part',
  nextPart: 'Next part',
  newer: 'Newer posts',
  older: 'Older posts',
  pageOf: 'Page {page} of {total}',
  inEnglish: 'In English',
  fallbackNotice: 'This post is not available in your language yet, so it is shown in English.',
  emptyTitle: 'Nothing here yet.',
  emptyBody: 'New posts appear here as soon as they are published.',
  event: 'Event',
  slides: 'Slides',
  video: 'Watch the recording',
  original: 'Read the original',
  topicsLabel: 'Topics',
};

const de: BrowseCopy = {
  kinds: {
    article: {
      one: 'Artikel',
      many: 'Artikel',
      meta: 'Ausführliche Artikel von Elsayed Abdulrahman über KI-Agenten, Backend-Engineering und Evaluierung.',
    },
    note: {
      one: 'Notiz',
      many: 'Notizen',
      meta: 'Kurze Notizen von Elsayed Abdulrahman aus der Arbeit an KI-Agenten und Backends.',
    },
    snippet: {
      one: 'Snippet',
      many: 'Snippets',
      meta: 'Code-Snippets von Elsayed Abdulrahman, jeweils mit einer kurzen Erklärung.',
    },
    talk: {
      one: 'Vortrag',
      many: 'Vorträge',
      meta: 'Vorträge von Elsayed Abdulrahman, mit Folien und Aufzeichnungen, wo es sie gibt.',
    },
    link: {
      one: 'Link',
      many: 'Links',
      meta: 'Lesenswerte Links mit Notizen von Elsayed Abdulrahman.',
    },
  },
  all: 'Alles',
  browse: 'Blog durchstöbern',
  posts: { one: '# Beitrag', other: '# Beiträge' },
  parts: { one: '# Teil', other: '# Teile' },
  topics: {
    title: 'Themen',
    eyebrow: 'Stöbern',
    meta: 'Alle Themen, über die Elsayed Abdulrahman schreibt, von KI-Agenten bis Backend-Engineering.',
    intro: 'Wähle ein Thema und sieh alles, was es dazu gibt.',
    empty: 'Noch keine Themen.',
  },
  series: {
    title: 'Serien',
    eyebrow: 'Stöbern',
    meta: 'Mehrteilige Serien von Elsayed Abdulrahman, am besten der Reihe nach gelesen.',
    intro: 'Größere Themen in mehreren Teilen. Am besten der Reihe nach lesen.',
    empty: 'Noch keine Serien.',
  },
  topicEyebrow: 'Thema',
  seriesEyebrow: 'Serie',
  partOf: 'Teil {position} von {total} in {name}',
  previousPart: 'Vorheriger Teil',
  nextPart: 'Nächster Teil',
  newer: 'Neuere Beiträge',
  older: 'Ältere Beiträge',
  pageOf: 'Seite {page} von {total}',
  inEnglish: 'Auf Englisch',
  fallbackNotice:
    'Diesen Beitrag gibt es noch nicht auf Deutsch, deshalb siehst du die englische Fassung.',
  emptyTitle: 'Hier ist noch nichts.',
  emptyBody: 'Neue Beiträge erscheinen hier, sobald sie veröffentlicht sind.',
  event: 'Veranstaltung',
  slides: 'Folien',
  video: 'Aufzeichnung ansehen',
  original: 'Zum Original',
  topicsLabel: 'Themen',
};

const ar: BrowseCopy = {
  kinds: {
    article: {
      one: 'مقال',
      many: 'مقالات',
      meta: 'مقالات مطوّلة من سيد عن الـ AI agents والـ Backend والتقييم.',
    },
    note: {
      one: 'ملاحظة',
      many: 'ملاحظات',
      meta: 'ملاحظات قصيرة من سيد مما تعلّمه أثناء بناء الـ AI agents والـ Backend.',
    },
    snippet: {
      one: 'مقتطف شيفرة',
      many: 'مقتطفات شيفرة',
      meta: 'مقتطفات شيفرة من سيد، لكل منها شرح قصير.',
    },
    talk: {
      one: 'محاضرة',
      many: 'محاضرات',
      meta: 'محاضرات سيد، مع الشرائح والتسجيلات إن وُجدت.',
    },
    link: {
      one: 'رابط',
      many: 'روابط',
      meta: 'روابط تستحق القراءة مع ملاحظات من سيد.',
    },
  },
  all: 'الكل',
  browse: 'تصفّح المدونة',
  posts: {
    zero: 'لا منشورات',
    one: 'منشور واحد',
    two: 'منشوران',
    few: '# منشورات',
    many: '# منشورًا',
    other: '# منشور',
  },
  parts: {
    zero: 'لا أجزاء',
    one: 'جزء واحد',
    two: 'جزآن',
    few: '# أجزاء',
    many: '# جزءًا',
    other: '# جزء',
  },
  topics: {
    title: 'الموضوعات',
    eyebrow: 'تصفّح',
    meta: 'كل الموضوعات التي يكتب عنها سيد، من الـ AI agents إلى الـ Backend.',
    intro: 'اختر موضوعًا لترى كل ما كُتب عنه.',
    empty: 'لا توجد موضوعات بعد.',
  },
  series: {
    title: 'السلاسل',
    eyebrow: 'تصفّح',
    meta: 'سلاسل من عدة أجزاء كتبها سيد، تُقرأ بالترتيب.',
    intro: 'موضوعات أطول مقسّمة إلى أجزاء. اقرأها بالترتيب.',
    empty: 'لا توجد سلاسل بعد.',
  },
  topicEyebrow: 'موضوع',
  seriesEyebrow: 'سلسلة',
  partOf: 'الجزء {position} من {total} في {name}',
  previousPart: 'الجزء السابق',
  nextPart: 'الجزء التالي',
  newer: 'منشورات أحدث',
  older: 'منشورات أقدم',
  pageOf: 'الصفحة {page} من {total}',
  inEnglish: 'بالإنجليزية',
  fallbackNotice: 'هذا المنشور غير متاح بالعربية بعد، لذلك تظهر نسخته الإنجليزية.',
  emptyTitle: 'لا شيء هنا بعد.',
  emptyBody: 'تظهر المنشورات الجديدة هنا فور نشرها.',
  event: 'الفعالية',
  slides: 'الشرائح',
  video: 'شاهد التسجيل',
  original: 'اقرأ المصدر',
  topicsLabel: 'الموضوعات',
};

// Regional Arabic interfaces show the shared Arabic posts; browsing labels stay in Modern Standard Arabic.
export const browseCopy: Record<Language, BrowseCopy> = {
  en,
  de,
  ar,
  'ar-gulf': ar,
  'ar-eg': ar,
};

export function plural(lang: Language, forms: PluralForms, count: number): string {
  const locale = lang === 'ar-gulf' || lang === 'ar-eg' ? 'ar' : lang;
  const category = new Intl.PluralRules(locale).select(count);
  const form = (count === 0 ? forms.zero : undefined) ?? forms[category] ?? forms.other;
  return form.replace('#', new Intl.NumberFormat(locale).format(count));
}

export const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match));
