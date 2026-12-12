import type { Language } from './routing';

/**
 * The privacy notice (system design §12). Every statement must match how the platform works: the facts come
 * from the architecture (ADR 0009, 0010, §12), the infra repository and Sayed. `{email}` becomes the contact
 * link. Change the date when the content changes.
 */
export type PrivacySection = {
  title: string;
  paragraphs: string[];
  list?: string[];
  /** Paragraphs after the list. */
  after?: string[];
};
export type PrivacyCopy = {
  meta: string;
  eyebrow: string;
  title: string;
  intro: string;
  updated: string;
  sections: PrivacySection[];
};

const en: PrivacyCopy = {
  meta: 'What sayedstack.com and Ask store about you, why, for how long, and how to get it deleted.',
  eyebrow: 'Privacy',
  title: 'Privacy notice',
  intro:
    'What this site and Ask store about you, why, for how long, and how to get a copy or have it deleted.',
  updated: 'Last updated: 6 December 2026',
  sections: [
    {
      title: 'Who is responsible',
      paragraphs: [
        'sayedstack.com, its API and Ask are run by Elsayed Abdulrahman. For anything about your data, write to {email}.',
      ],
    },
    {
      title: 'Reading the site',
      paragraphs: [
        'The site sets no cookies and uses no analytics or tracking. It remembers your theme and language choice in your browser’s local storage, which stays on your device.',
        'Fonts and scripts come from this site. Images in posts come from media.sayedstack.com, which runs on Cloudflare R2, so Cloudflare receives your IP address to deliver them. Embedded videos load from YouTube (youtube-nocookie.com) only after you press play.',
      ],
    },
    {
      title: 'Server logs',
      paragraphs: [
        'When your browser asks sayedstack.com or one of its subdomains for something, the gateway logs the time, your IP address, the host name, the request method and the response status. It does not log the page address or query string.',
        'Logs are used to run the service and to find faults and abuse (legitimate interest, Art. 6(1)(f) GDPR). They are sent to Grafana Cloud (Grafana Labs, EU region) and kept for up to 30 days.',
      ],
    },
    {
      title: 'Asking without an account',
      paragraphs: [
        'You can ask a public question or start a private conversation without an account, including from a blog post. Ask stores the messages, any title, topic, nickname and related post. Public questions and answers can appear on Ask and beneath the related post. Private conversations stay between you and Sayed.',
        'For a work conversation, Ask also stores the purpose (hiring or freelance) and any name, company, role or project link, and contact details you choose to add. These stay private and are deleted with the thread.',
        'To limit abuse, Ask processes your IP address and stores only a keyed hash, removed after 7 days. Anonymous conversations with no activity for 12 months are deleted. Other threads remain until you or Sayed deletes them, or you delete your account.',
        'After asking you get a secret return link. Ask stores only a hash of it, so a lost link cannot be recovered.',
        'Ask sends no email notifications. Save the return link and come back to check for a reply. You can delete your thread through that link.',
        'The legal basis is your request (Art. 6(1)(b) GDPR) for the thread and legitimate interest (Art. 6(1)(f)) for abuse limits. For help deleting an anonymous thread, write to {email}.',
      ],
    },
    {
      title: 'Signing in with GitHub',
      paragraphs: [
        'To like answers and keep your questions in one place, you can sign in to Ask with GitHub. Then the following is stored:',
      ],
      list: [
        'your GitHub user ID, username, display name and avatar address;',
        'your questions, your likes, and when you last looked at your answers;',
        'sign-in cookies on auth.sayedstack.com that keep you signed in: a session for up to 30 days and a refresh token for up to 90 days.',
      ],
      after: [
        'Your name and avatar appear next to a public question only if you choose that. GitHub (GitHub, Inc., USA) handles the sign-in itself under its own privacy statement. The legal basis is providing the account you asked for (Art. 6(1)(b) GDPR).',
      ],
    },
    {
      title: 'Getting a copy and deleting your account',
      paragraphs: [
        'Signed in, you can download your data and delete your account on Ask. Deleting removes your account, your questions and your likes.',
      ],
    },
    {
      title: 'Backups',
      paragraphs: [
        'The databases are backed up every night, encrypted, to Cloudflare R2, and backups are kept for up to 8 weeks. Deleted data can stay inside them until then. The key to decrypt them is not kept on the server.',
      ],
    },
    {
      title: 'Who handles data for this site',
      paragraphs: [],
      list: [
        'Contabo: the server the site, API and Ask run on;',
        'Grafana Labs: logs and monitoring, EU region;',
        'Cloudflare: images in posts and encrypted backups (R2);',
        'GitHub: sign-in, only if you choose it;',
        'YouTube: embedded videos, only after you press play.',
      ],
    },
    {
      title: 'Your rights',
      paragraphs: [
        'You can ask for access to your data, a copy of it, its correction or deletion, or to restrict its processing, and you can object to processing based on legitimate interest. Write to {email}. You can also complain to a data protection supervisory authority.',
      ],
    },
  ],
};

const de: PrivacyCopy = {
  meta: 'Was sayedstack.com und Ask über dich speichern, warum, wie lange und wie du es löschen lassen kannst.',
  eyebrow: 'Datenschutz',
  title: 'Datenschutzerklärung',
  intro:
    'Was diese Website und Ask über dich speichern, warum, wie lange und wie du eine Kopie bekommst oder es löschen lässt.',
  updated: 'Stand: 6. Dezember 2026',
  sections: [
    {
      title: 'Verantwortlich',
      paragraphs: [
        'sayedstack.com, die API und Ask betreibt Elsayed Abdulrahman. Für alle Fragen zu deinen Daten schreib an {email}.',
      ],
    },
    {
      title: 'Lesen der Website',
      paragraphs: [
        'Die Website setzt keine Cookies und nutzt keine Analyse- oder Tracking-Werkzeuge. Deine Wahl von Theme und Sprache speichert sie im lokalen Speicher deines Browsers; das bleibt auf deinem Gerät.',
        'Schriften und Skripte kommen von dieser Website. Bilder in Beiträgen kommen von media.sayedstack.com, das auf Cloudflare R2 läuft; Cloudflare erhält dafür deine IP-Adresse. Eingebettete Videos lädt YouTube (youtube-nocookie.com) erst, wenn du auf Abspielen drückst.',
      ],
    },
    {
      title: 'Server-Logs',
      paragraphs: [
        'Wenn dein Browser etwas von sayedstack.com oder einer Subdomain abruft, protokolliert das Gateway Zeitpunkt, IP-Adresse, Hostnamen, Anfragemethode und Antwortstatus. Die Seitenadresse und Query-Parameter werden nicht protokolliert.',
        'Die Logs dienen dem Betrieb und dem Finden von Fehlern und Missbrauch (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO). Sie gehen an Grafana Cloud (Grafana Labs, Region EU) und werden bis zu 30 Tage aufbewahrt.',
      ],
    },
    {
      title: 'Fragen ohne Konto',
      paragraphs: [
        'Du kannst ohne Konto eine öffentliche Frage stellen oder ein privates Gespräch beginnen, auch direkt unter einem Blogbeitrag. Ask speichert die Nachrichten sowie optionale Titel, Themen, Spitznamen und den zugehörigen Beitrag. Öffentliche Fragen und Antworten können auf Ask und unter dem Beitrag erscheinen. Private Gespräche bleiben zwischen dir und Sayed.',
        'Bei beruflichen Gesprächen speichert Ask außerdem den Zweck (Anstellung oder Freelance) und freiwillige Angaben zu Name, Unternehmen, Stellen- oder Projektlink und Kontakt. Diese bleiben privat und werden mit dem Thread gelöscht.',
        'Zum Schutz vor Missbrauch verarbeitet Ask deine IP-Adresse und speichert nur einen mit Schlüssel gebildeten Hash, der nach 7 Tagen entfernt wird. Anonyme Gespräche werden nach 12 Monaten ohne Aktivität gelöscht. Andere Threads bleiben, bis du oder Sayed sie löscht oder du dein Konto löschst.',
        'Nach dem Fragen bekommst du einen geheimen Rückkehr-Link. Ask speichert nur einen Hash davon; ein verlorener Link lässt sich nicht wiederherstellen.',
        'Ask verschickt keine E-Mail-Benachrichtigungen. Bewahre den Rückkehr-Link auf und schaue nach einer Antwort. Über den Link kannst du deinen Thread auch löschen.',
        'Rechtsgrundlage ist deine Anfrage (Art. 6 Abs. 1 lit. b DSGVO) für den Thread und berechtigtes Interesse (lit. f) für die Missbrauchsgrenzen. Für Hilfe beim Löschen eines anonymen Threads schreib an {email}.',
      ],
    },
    {
      title: 'Anmelden mit GitHub',
      paragraphs: [
        'Um Antworten zu liken und deine Fragen an einem Ort zu haben, kannst du dich bei Ask mit GitHub anmelden. Dann wird gespeichert:',
      ],
      list: [
        'deine GitHub-Nutzer-ID, dein Nutzername, Anzeigename und die Adresse deines Avatars;',
        'deine Fragen, deine Likes und wann du zuletzt nach deinen Antworten gesehen hast;',
        'Anmelde-Cookies auf auth.sayedstack.com, die dich angemeldet halten: eine Sitzung für bis zu 30 Tage und ein Refresh-Token für bis zu 90 Tage.',
      ],
      after: [
        'Name und Avatar erscheinen neben einer öffentlichen Frage nur, wenn du das wählst. Die Anmeldung selbst verarbeitet GitHub (GitHub, Inc., USA) nach seiner eigenen Datenschutzerklärung. Rechtsgrundlage ist die Bereitstellung des Kontos, das du angelegt hast (Art. 6 Abs. 1 lit. b DSGVO).',
      ],
    },
    {
      title: 'Kopie und Löschung deines Kontos',
      paragraphs: [
        'Angemeldet kannst du deine Daten auf Ask herunterladen und dein Konto löschen. Das Löschen entfernt dein Konto, deine Fragen und deine Likes.',
      ],
    },
    {
      title: 'Backups',
      paragraphs: [
        'Die Datenbanken werden jede Nacht verschlüsselt in Cloudflare R2 gesichert und bis zu 8 Wochen aufbewahrt. Gelöschte Daten können bis dahin in den Backups bleiben. Der Schlüssel zum Entschlüsseln liegt nicht auf dem Server.',
      ],
    },
    {
      title: 'Wer Daten für diese Website verarbeitet',
      paragraphs: [],
      list: [
        'Contabo: der Server, auf dem Website, API und Ask laufen;',
        'Grafana Labs: Logs und Monitoring, Region EU;',
        'Cloudflare: Bilder in Beiträgen und verschlüsselte Backups (R2);',
        'GitHub: Anmeldung, nur wenn du sie wählst;',
        'YouTube: eingebettete Videos, erst wenn du auf Abspielen drückst.',
      ],
    },
    {
      title: 'Deine Rechte',
      paragraphs: [
        'Du kannst Auskunft über deine Daten, eine Kopie, Berichtigung oder Löschung oder die Einschränkung der Verarbeitung verlangen und der Verarbeitung auf Grundlage berechtigter Interessen widersprechen. Schreib dazu an {email}. Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren.',
      ],
    },
  ],
};

const ar: PrivacyCopy = {
  meta: 'ما يخزّنه sayedstack.com وAsk عنك، ولماذا، وإلى متى، وكيف تطلب حذفه.',
  eyebrow: 'الخصوصية',
  title: 'إشعار الخصوصية',
  intro: 'ما يخزّنه هذا الموقع وAsk عنك، ولماذا، وإلى متى، وكيف تحصل على نسخة منه أو تطلب حذفه.',
  updated: 'آخر تحديث: 6 ديسمبر 2026',
  sections: [
    {
      title: 'المسؤول',
      paragraphs: [
        'يدير sayedstack.com وواجهته البرمجية وAsk السيد عبد الرحمن (Elsayed Abdulrahman). لأي سؤال عن بياناتك راسل {email}.',
      ],
    },
    {
      title: 'تصفّح الموقع',
      paragraphs: [
        'لا يضع الموقع ملفات تعريف الارتباط (cookies) ولا يستخدم أي أدوات تحليل أو تتبّع. يحفظ اختيارك للمظهر واللغة في التخزين المحلي لمتصفحك، ويبقى ذلك على جهازك.',
        'الخطوط والسكربتات تأتي من الموقع نفسه. صور المنشورات تأتي من media.sayedstack.com الذي يعمل على Cloudflare R2، لذا تتلقى Cloudflare عنوان IP الخاص بك لتوصيلها. مقاطع الفيديو المضمّنة لا تُحمَّل من YouTube (youtube-nocookie.com) إلا بعد أن تضغط تشغيل.',
      ],
    },
    {
      title: 'سجلات الخادم',
      paragraphs: [
        'عندما يطلب متصفحك شيئًا من sayedstack.com أو أحد نطاقاته الفرعية، تسجّل البوابة الوقت وعنوان IP واسم النطاق وطريقة الطلب وحالة الاستجابة. لا يُسجَّل عنوان الصفحة ولا معاملات الاستعلام.',
        'تُستخدم السجلات لتشغيل الخدمة واكتشاف الأعطال وإساءة الاستخدام (المصلحة المشروعة، المادة 6(1)(f) من اللائحة العامة لحماية البيانات). تُرسل إلى Grafana Cloud (Grafana Labs، منطقة الاتحاد الأوروبي) وتُحفظ حتى 30 يومًا.',
      ],
    },
    {
      title: 'السؤال بدون حساب',
      paragraphs: [
        'يمكنك طرح سؤال عام أو بدء محادثة خاصة دون حساب، بما في ذلك من داخل المقال. يخزّن Ask الرسائل وأي عنوان أو موضوع أو اسم مستعار والمقال المرتبط. قد تظهر الأسئلة العامة وإجاباتها على Ask وتحت المقال. تبقى المحادثات الخاصة بينك وبين سيد.',
        'في محادثات العمل يخزّن Ask أيضًا الغرض (التوظيف أو العمل الحر) وأي اسم أو شركة أو رابط وظيفة أو مشروع أو وسيلة تواصل تختار إضافتها. تبقى هذه البيانات خاصة وتُحذف مع المحادثة.',
        'للحد من الإساءة يعالج Ask عنوان IP ولا يخزّن إلا قيمة مجزّأة بمفتاح سري تُزال بعد 7 أيام. تُحذف المحادثات المجهولة بعد 12 شهرًا دون نشاط. تبقى المحادثات الأخرى حتى تحذفها أنت أو سيد أو تحذف حسابك.',
        'بعد السؤال تحصل على رابط عودة سري. لا يخزّن Ask منه إلا قيمة مجزّأة، لذا لا يمكن استعادة الرابط إن فقدته.',
        'لا يرسل Ask إشعارات بالبريد الإلكتروني. احتفظ برابط العودة وتفقّد الرد بنفسك. يمكنك حذف محادثتك من خلال الرابط.',
        'الأساس القانوني هو طلبك (المادة 6(1)(b)) بالنسبة للمحادثة، والمصلحة المشروعة (المادة 6(1)(f)) بالنسبة لحدود الاستخدام. للمساعدة في حذف محادثة مجهولة الهوية راسل {email}.',
      ],
    },
    {
      title: 'تسجيل الدخول عبر GitHub',
      paragraphs: [
        'لتسجيل الإعجاب بالإجابات وجمع أسئلتك في مكان واحد، يمكنك تسجيل الدخول إلى Ask عبر GitHub. عندها يُخزَّن ما يلي:',
      ],
      list: [
        'معرّف مستخدم GitHub واسم المستخدم والاسم المعروض وعنوان صورتك الرمزية؛',
        'أسئلتك وإعجاباتك ووقت آخر اطلاع لك على إجاباتك؛',
        'ملفات تعريف ارتباط لتسجيل الدخول على auth.sayedstack.com تُبقيك مسجّلًا: جلسة حتى 30 يومًا ورمز تحديث حتى 90 يومًا.',
      ],
      after: [
        'لا يظهر اسمك وصورتك بجانب سؤال عام إلا إذا اخترت ذلك. تتولى GitHub (GitHub, Inc.، الولايات المتحدة) عملية تسجيل الدخول نفسها وفق سياسة الخصوصية الخاصة بها. الأساس القانوني هو تقديم الحساب الذي طلبته (المادة 6(1)(b)).',
      ],
    },
    {
      title: 'الحصول على نسخة وحذف حسابك',
      paragraphs: [
        'بعد تسجيل الدخول يمكنك تنزيل بياناتك وحذف حسابك على Ask. الحذف يزيل حسابك وأسئلتك وإعجاباتك.',
      ],
    },
    {
      title: 'النسخ الاحتياطية',
      paragraphs: [
        'تُنسخ قواعد البيانات احتياطيًا كل ليلة بشكل مشفّر إلى Cloudflare R2، وتُحفظ النسخ حتى 8 أسابيع. قد تبقى البيانات المحذوفة فيها حتى ذلك الحين. مفتاح فك التشفير غير محفوظ على الخادم.',
      ],
    },
    {
      title: 'من يعالج البيانات لهذا الموقع',
      paragraphs: [],
      list: [
        'Contabo: الخادم الذي يعمل عليه الموقع والواجهة البرمجية وAsk؛',
        'Grafana Labs: السجلات والمراقبة، منطقة الاتحاد الأوروبي؛',
        'Cloudflare: صور المنشورات والنسخ الاحتياطية المشفّرة (R2)؛',
        'GitHub: تسجيل الدخول، فقط إن اخترته؛',
        'YouTube: مقاطع الفيديو المضمّنة، فقط بعد أن تضغط تشغيل.',
      ],
    },
    {
      title: 'حقوقك',
      paragraphs: [
        'يمكنك طلب الاطلاع على بياناتك أو نسخة منها أو تصحيحها أو حذفها أو تقييد معالجتها، والاعتراض على المعالجة القائمة على المصلحة المشروعة. راسل {email}. ويمكنك أيضًا تقديم شكوى إلى سلطة رقابية لحماية البيانات.',
      ],
    },
  ],
};

// The notice is legal text, so regional Arabic interfaces show the Modern Standard Arabic version.
export const privacyCopy: Record<Language, PrivacyCopy> = {
  en,
  de,
  ar,
  'ar-gulf': ar,
  'ar-eg': ar,
};
