import type { Language } from './routing';

export type AskFormCopy = {
  eyebrow: string;
  title: string;
  intro: string;
  public: string;
  publicHelp: string;
  private: string;
  privateHelp: string;
  question: string;
  placeholder: string;
  count: string;
  submit: string;
  sending: string;
  success: string;
  keepLink: string;
  publicNext: string;
  privateNext: string;
  openThread: string;
  returnLink: string;
  copy: string;
  copied: string;
  limited: string;
  postGone: string;
  unavailable: string;
  error: string;
};

const en: AskFormCopy = {
  eyebrow: 'ASK ABOUT THIS POST',
  title: 'What would you like to know?',
  intro: 'Ask here without leaving the article. Your question becomes a thread on Ask Sayed.',
  public: 'Public question',
  publicHelp: 'Sayed can publish it with his answer.',
  private: 'Private conversation',
  privateHelp: 'Only you and Sayed can read it.',
  question: 'Your question',
  placeholder: 'Ask about an idea, decision, or detail in this post…',
  count: '{count} / 2,000',
  submit: 'Send question',
  sending: 'Sending…',
  success: 'Your thread is ready.',
  keepLink: 'Keep this secret link. It is the only way to return without an account.',
  publicNext: 'Your question can appear publicly after Sayed answers it.',
  privateNext: 'Your conversation stays private between you and Sayed.',
  openThread: 'Open your thread',
  returnLink: 'Your secret return link',
  copy: 'Copy link',
  copied: 'Copied',
  limited: 'You have sent too many questions for now. Please try again later.',
  postGone: 'This post can no longer receive questions.',
  unavailable: 'Ask is temporarily unavailable. Please try again shortly.',
  error: 'The question could not be sent. Please try again.',
};

const de: AskFormCopy = {
  eyebrow: 'FRAGE ZU DIESEM BEITRAG',
  title: 'Was möchtest du wissen?',
  intro: 'Frag direkt hier. Deine Frage wird zu einem Thread auf Ask Sayed.',
  public: 'Öffentliche Frage',
  publicHelp: 'Sayed kann sie zusammen mit seiner Antwort veröffentlichen.',
  private: 'Privates Gespräch',
  privateHelp: 'Nur du und Sayed können es lesen.',
  question: 'Deine Frage',
  placeholder: 'Frag nach einer Idee, Entscheidung oder einem Detail aus dem Beitrag…',
  count: '{count} / 2.000',
  submit: 'Frage senden',
  sending: 'Wird gesendet…',
  success: 'Dein Thread ist bereit.',
  keepLink: 'Bewahre diesen geheimen Link auf. Ohne Konto ist er dein einziger Rückweg.',
  publicNext: 'Nach Sayeds Antwort kann deine Frage öffentlich erscheinen.',
  privateNext: 'Das Gespräch bleibt privat zwischen dir und Sayed.',
  openThread: 'Thread öffnen',
  returnLink: 'Dein geheimer Rückkehr-Link',
  copy: 'Link kopieren',
  copied: 'Kopiert',
  limited: 'Du hast vorerst zu viele Fragen gesendet. Bitte versuche es später erneut.',
  postGone: 'Zu diesem Beitrag können keine Fragen mehr gestellt werden.',
  unavailable: 'Ask ist vorübergehend nicht erreichbar. Bitte versuche es gleich noch einmal.',
  error: 'Die Frage konnte nicht gesendet werden. Bitte versuche es erneut.',
};

const ar: AskFormCopy = {
  eyebrow: 'اسأل عن هذا المقال',
  title: 'ماذا تريد أن تعرف؟',
  intro: 'اسأل من هنا دون مغادرة المقال. سيتحوّل سؤالك إلى محادثة على Ask Sayed.',
  public: 'سؤال عام',
  publicHelp: 'يمكن لسيد نشره مع إجابته.',
  private: 'محادثة خاصة',
  privateHelp: 'لا يراها إلا أنت وسيد.',
  question: 'سؤالك',
  placeholder: 'اسأل عن فكرة أو قرار أو تفصيل في هذا المقال…',
  count: '{count} / ٢٬٠٠٠',
  submit: 'إرسال السؤال',
  sending: 'جارٍ الإرسال…',
  success: 'محادثتك جاهزة.',
  keepLink: 'احتفظ بهذا الرابط السري؛ فهو طريقك الوحيد للعودة من دون حساب.',
  publicNext: 'قد يظهر سؤالك علنًا بعد أن يجيب عنه سيد.',
  privateNext: 'ستبقى المحادثة خاصة بينك وبين سيد.',
  openThread: 'فتح المحادثة',
  returnLink: 'رابط العودة السري',
  copy: 'نسخ الرابط',
  copied: 'تم النسخ',
  limited: 'أرسلت أسئلة كثيرة الآن. حاول مرة أخرى لاحقًا.',
  postGone: 'لم يعد هذا المقال متاحًا لاستقبال الأسئلة.',
  unavailable: 'خدمة Ask غير متاحة مؤقتًا. حاول مرة أخرى بعد قليل.',
  error: 'تعذّر إرسال السؤال. حاول مرة أخرى.',
};

export const askFormCopy: Record<Language, AskFormCopy> = {
  en,
  de,
  ar,
  'ar-gulf': ar,
  'ar-eg': ar,
};
