import type { Language } from './routing';

const en = {
  homeLead: 'A question that doesn’t fit a blog post?',
  homeBody: 'I keep public answers and private conversations on Ask Sayed.',
  homeAction: 'Ask about AI or backend',
  experienceLabel: 'Behind the résumé',
  experienceTitle: 'Want to know more about the work?',
  experienceBody: 'Ask about a technical decision, leading a team, or moving from backend into AI.',
  experienceAction: 'Ask about my experience',
  experienceWork: 'Have a role or project in mind?',
  contactMeta:
    'Reach Elsayed Abdulrahman on Ask Sayed: public questions, private conversations, hiring and freelance work.',
  contactIntro:
    'A question, a hello, or something to work on together? Start on Ask Sayed. Choose a private conversation or a question others can learn from.',
  contactLabel: 'On Ask Sayed',
  contactTitle: 'What brings you here?',
  privateTitle: 'Just between us',
  privateBody: 'Start a private conversation. Only you and I can read it.',
  privateAction: 'Talk privately',
  publicTitle: 'A question others might share',
  publicBody:
    'Ask about engineering, career, or something I’ve written. Your question can be published with my answer.',
  publicAction: 'Ask a public question',
  workTitle: 'A role or a project',
  workBody: 'Share an opportunity and any useful details in a private work conversation.',
  workAction: 'Talk about work',
  contactNote:
    'No account needed. Keep your return link to check for a reply. Ask sends no email notifications.',
  elsewhere: 'Or find me elsewhere',
  blogLead: 'Prefer a conversation to an article?',
  blogAction: 'Explore questions and answers on Ask Sayed',
};
type EntryCopy = typeof en;
const de: EntryCopy = {
  homeLead: 'Eine Frage, die in keinen Blogbeitrag passt?',
  homeBody: 'Öffentliche Antworten und private Gespräche findest du auf Ask Sayed.',
  homeAction: 'Frag mich zu KI oder Backend',
  experienceLabel: 'Hinter dem Lebenslauf',
  experienceTitle: 'Möchtest du mehr über die Arbeit wissen?',
  experienceBody:
    'Frag nach einer technischen Entscheidung, Teamführung oder dem Wechsel vom Backend zur KI.',
  experienceAction: 'Frag nach meiner Erfahrung',
  experienceWork: 'Eine Stelle oder ein Projekt im Kopf?',
  contactMeta:
    'Erreiche Elsayed Abdulrahman auf Ask Sayed: öffentliche Fragen, private Gespräche, Stellenangebote und Freelance-Projekte.',
  contactIntro:
    'Eine Frage, ein Hallo oder eine Idee für die Zusammenarbeit? Starte auf Ask Sayed. Wähle ein privates Gespräch oder eine Frage, von der auch andere lernen können.',
  contactLabel: 'Auf Ask Sayed',
  contactTitle: 'Was führt dich her?',
  privateTitle: 'Unter uns',
  privateBody: 'Starte ein privates Gespräch. Nur du und ich können es lesen.',
  privateAction: 'Privat sprechen',
  publicTitle: 'Eine Frage, die auch andere haben',
  publicBody:
    'Frag nach Technik, Karriere oder einem meiner Beiträge. Deine Frage kann mit meiner Antwort veröffentlicht werden.',
  publicAction: 'Öffentlich fragen',
  workTitle: 'Eine Stelle oder ein Projekt',
  workBody: 'Teile ein Angebot und hilfreiche Details in einem privaten beruflichen Gespräch.',
  workAction: 'Über die Arbeit sprechen',
  contactNote:
    'Kein Konto nötig. Bewahre deinen Rückkehr-Link auf und schaue nach einer Antwort. Ask verschickt keine E-Mail-Benachrichtigungen.',
  elsewhere: 'Oder finde mich hier',
  blogLead: 'Lieber ein Gespräch als ein Artikel?',
  blogAction: 'Fragen und Antworten auf Ask Sayed entdecken',
};
const ar: EntryCopy = {
  homeLead: 'عندك سؤال لا يناسب مقالًا بعينه؟',
  homeBody: 'ستجد إجاباتي العامة ومحادثاتك الخاصة معي على Ask Sayed.',
  homeAction: 'اسألني عن الذكاء الاصطناعي أو الباك إند',
  experienceLabel: 'ما وراء السيرة الذاتية',
  experienceTitle: 'تريد أن تعرف المزيد عن الشغل؟',
  experienceBody:
    'اسألني عن قرار تقني، أو قيادة فريق، أو الانتقال من الباك إند إلى الذكاء الاصطناعي.',
  experienceAction: 'اسألني عن خبرتي',
  experienceWork: 'عندك وظيفة أو مشروع في بالك؟',
  contactMeta:
    'تواصل مع السيد عبد الرحمن على Ask Sayed: أسئلة عامة، ومحادثات خاصة، وفرص توظيف وعمل حر.',
  contactIntro:
    'سؤال، أو سلام، أو فرصة نشتغل عليها معًا؟ ابدأ على Ask Sayed. اختر محادثة خاصة أو سؤالًا يستفيد الآخرون من إجابته.',
  contactLabel: 'على Ask Sayed',
  contactTitle: 'كيف تحب أن نتواصل؟',
  privateTitle: 'بيني وبينك',
  privateBody: 'ابدأ محادثة خاصة لا يقرأها إلا أنا وأنت.',
  privateAction: 'ابدأ محادثة خاصة',
  publicTitle: 'سؤال قد يهم غيرك أيضًا',
  publicBody: 'اسأل عن البرمجة، أو المسار المهني، أو شيء كتبته. قد أنشر سؤالك مع إجابتي.',
  publicAction: 'اطرح سؤالًا عامًا',
  workTitle: 'وظيفة أو مشروع',
  workBody: 'احكِ لي عن الفرصة وأي تفاصيل مفيدة في محادثة عمل خاصة.',
  workAction: 'لنتحدث عن الشغل',
  contactNote:
    'لا تحتاج إلى حساب. احتفظ برابط العودة لتفقّد الرد؛ لا يرسل Ask إشعارات بالبريد الإلكتروني.',
  elsewhere: 'أو تجدني هنا',
  blogLead: 'تفضّل الحوار بدل قراءة مقال؟',
  blogAction: 'تصفّح الأسئلة والإجابات على Ask Sayed',
};
export const askEntryCopy: Record<Language, EntryCopy> = { en, de, ar, 'ar-gulf': ar, 'ar-eg': ar };
