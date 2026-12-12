import type { Language } from './routing';

const en = {
  homeAction: 'For hiring teams',
  footerAction: 'For hiring teams',
  pageTitle: 'For hiring teams',
  meta: 'The short version of Elsayed Abdulrahman’s experience for hiring teams: AI agents, backend engineering and a public SayedStack project in Munich.',
  eyebrow: 'For hiring teams',
  title: 'Senior AI Agents & Backend Engineer in Munich.',
  // {years} is replaced with the years since the career start.
  intro:
    'I’m Sayed. I build AI agents on top of {years}+ years of backend engineering, and I lead an engineering team. If you are hiring for GenAI or backend roles, here is the short version. The [full experience](/experience) and [what I write about](/blog) go deeper.',
  download: 'Download résumé',
  pdfNote: 'English PDF · current CV',
  snapshot: 'In short',
  snapshotItems: [
    'Building GenAI systems since 2025: AI agents, MCP, RAG and multi-agent systems.',
    'Leading an engineering team since January 2026.',
    '{years}+ years of backend: microservices, event-driven systems, Kafka and RabbitMQ.',
    'BSc Computer Science, Mansoura University (grade A).',
  ],
  careerLabel: 'Career path',
  careerTitle: 'Experience in context.',
  careerAction: 'Full experience',
  contactLabel: 'Next step',
  contactTitle: 'Hiring for a GenAI or backend role?',
  contactBody: 'Email me the role and a little about the team, or message me on LinkedIn.',
  contactAction: 'Email Sayed',
  linkedinAction: 'Message on LinkedIn',
};

type RecruiterCopy = typeof en;

const de: RecruiterCopy = {
  homeAction: 'Für Recruiting-Teams',
  footerAction: 'Für Recruiting-Teams',
  pageTitle: 'Für Recruiting-Teams',
  meta: 'Elsayed Abdulrahman auf einen Blick für Recruiting-Teams: KI-Agenten, Backend-Engineering und das öffentliche Projekt SayedStack in München.',
  eyebrow: 'Für Recruiting-Teams',
  title: 'Senior Engineer für KI-Agenten und Backend in München.',
  intro:
    'Ich bin Sayed. Ich baue KI-Agenten, mit über {years} Jahren Backend-Erfahrung als Fundament, und leite ein Engineering-Team. Wenn du eine Stelle im Bereich GenAI oder Backend besetzt, findest du hier das Wichtigste. Mehr dazu in meinem [Werdegang](/experience) und im [Blog](/blog).',
  download: 'Lebenslauf herunterladen',
  pdfNote: 'Aktueller Lebenslauf · PDF auf Englisch',
  snapshot: 'Auf einen Blick',
  snapshotItems: [
    'Seit 2025 baue ich GenAI-Systeme: KI-Agenten, MCP, RAG und Multi-Agent-Systeme.',
    'Seit Januar 2026 Teamlead eines Engineering-Teams.',
    'Über {years} Jahre Backend: Microservices, Event-driven Architecture, Kafka und RabbitMQ.',
    'B.Sc. Informatik, Universität Mansoura (Note A).',
  ],
  careerLabel: 'Werdegang',
  careerTitle: 'Stationen im Überblick.',
  careerAction: 'Ganzer Werdegang',
  contactLabel: 'Nächster Schritt',
  contactTitle: 'Offene Stelle im Bereich GenAI oder Backend?',
  contactBody:
    'Schick mir die Stellenbeschreibung und ein paar Worte zum Team per E-Mail oder schreib mir auf LinkedIn.',
  contactAction: 'E-Mail an Sayed',
  linkedinAction: 'Nachricht auf LinkedIn',
};

const ar: RecruiterCopy = {
  homeAction: 'لفرق التوظيف',
  footerAction: 'لفرق التوظيف',
  pageTitle: 'لفرق التوظيف',
  meta: 'ملخص خبرة السيد عبد الرحمن لفرق التوظيف: وكلاء الذكاء الاصطناعي وهندسة الـ Backend ومشروع SayedStack العلني في ميونخ.',
  eyebrow: 'لفرق التوظيف',
  title: 'مهندس أول لوكلاء الذكاء الاصطناعي والـ Backend في ميونخ.',
  intro:
    'أنا سيد. أبني AI agents على خبرة تتجاوز {years} سنوات في الـ Backend، وأقود فريقًا هندسيًا. إن كانت لديك وظيفة في GenAI أو Backend، فهذا ملخص سريع، والتفاصيل في [صفحة الخبرة](/experience) و[المدونة](/blog).',
  download: 'تنزيل السيرة الذاتية',
  pdfNote: 'السيرة الحالية · PDF بالإنجليزية',
  snapshot: 'نظرة سريعة',
  snapshotItems: [
    'أبني أنظمة GenAI منذ 2025: الـ AI agents والـ MCP والـ RAG والـ multi-agent systems.',
    'أقود فريقًا هندسيًا منذ يناير 2026.',
    'أكثر من {years} سنوات في الـ Backend: الـ microservices وأنظمة الـ event-driven والـ Kafka والـ RabbitMQ.',
    'بكالوريوس علوم الحاسب، جامعة المنصورة (تقدير A).',
  ],
  careerLabel: 'المسيرة المهنية',
  careerTitle: 'الخبرة باختصار.',
  careerAction: 'الخبرة كاملة',
  contactLabel: 'الخطوة التالية',
  contactTitle: 'لديك وظيفة في GenAI أو Backend؟',
  contactBody: 'أرسل لي تفاصيل الوظيفة ونبذة عن الفريق بالبريد، أو راسلني على LinkedIn.',
  contactAction: 'راسل سيد',
  linkedinAction: 'راسلني على LinkedIn',
};

const arGulf: RecruiterCopy = {
  ...ar,
  meta: 'ملخص خبرة السيد عبد الرحمن لفرق التوظيف: AI agents والباك إند ومشروع SayedStack العلني في ميونخ.',
  intro:
    'أنا سيد. أبني AI agents على خبرة أكثر من {years} سنين في الباك إند، وأقود فريق هندسي. إذا عندك وظيفة في GenAI أو الباك إند، هذا ملخص سريع، والتفاصيل تلقاها في [صفحة الخبرة](/experience) و[المدونة](/blog).',
  download: 'حمّل السي في',
  pdfNote: 'السي في الحالي · PDF بالإنجليزي',
  snapshot: 'باختصار',
  snapshotItems: [
    'أبني أنظمة GenAI من 2025: الـ AI agents والـ MCP والـ RAG والـ multi-agent systems.',
    'أقود فريق هندسي من يناير 2026.',
    'أكثر من {years} سنين باك إند: الـ microservices والـ event-driven systems والـ Kafka والـ RabbitMQ.',
    'بكالوريوس علوم الحاسب، جامعة المنصورة (تقدير A).',
  ],
  careerLabel: 'المسيرة',
  contactLabel: 'الخطوة الجاية',
  contactTitle: 'عندك وظيفة في GenAI أو الباك إند؟',
  contactBody: 'أرسل لي تفاصيل الوظيفة ونبذة عن الفريق على الإيميل، أو كلّمني في LinkedIn.',
  contactAction: 'أرسل لسيد إيميل',
  linkedinAction: 'كلّمني في LinkedIn',
};

const arEgyptian: RecruiterCopy = {
  ...ar,
  meta: 'ملخص خبرة السيد عبد الرحمن لفرق التوظيف: AI agents والباك إند ومشروع SayedStack العلني في ميونخ.',
  title: 'مهندس سينيور للـ AI agents والـ Backend في ميونخ.',
  intro:
    'أنا سيد. ببني AI agents على خبرة أكتر من {years} سنين باك إند، وماسك تيم هندسي. لو عندك وظيفة في GenAI أو باك إند، ده ملخص سريع، والتفاصيل في [صفحة الخبرة](/experience) و[المدونة](/blog).',
  download: 'نزّل الـ CV',
  pdfNote: 'الـ CV الحالي · PDF إنجليزي',
  snapshot: 'من الآخر',
  snapshotItems: [
    'ببني أنظمة GenAI من 2025: الـ AI agents والـ MCP والـ RAG والـ multi-agent systems.',
    'ماسك تيم هندسي من يناير 2026.',
    'أكتر من {years} سنين باك إند: الـ microservices والـ event-driven systems والـ Kafka والـ RabbitMQ.',
    'بكالوريوس علوم الحاسب، جامعة المنصورة (تقدير A).',
  ],
  careerLabel: 'المشوار',
  contactLabel: 'الخطوة الجاية',
  contactTitle: 'عندك وظيفة في GenAI أو باك إند؟',
  contactBody: 'ابعتلي تفاصيل الوظيفة ونبذة عن التيم على الإيميل، أو كلّمني على LinkedIn.',
  contactAction: 'ابعت لسيد إيميل',
  linkedinAction: 'كلّمني على LinkedIn',
};

export const recruiterCopy: Record<Language, RecruiterCopy> = {
  en,
  de,
  ar,
  'ar-gulf': arGulf,
  'ar-eg': arEgyptian,
};
