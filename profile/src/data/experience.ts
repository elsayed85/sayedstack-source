import type { Language } from '../i18n/routing.ts';

export type ExperienceRole = {
  id: string;
  title: string;
  /** Shown for roles inside the "Earlier" group, where each role has its own company. */
  company?: string;
  employment?: string;
  start: string;
  end?: string;
  location?: string;
  mode?: string;
  summary?: string;
  bullets: readonly string[];
  skills: readonly string[];
};

export type ExperienceGroup = {
  id: 'innoscripta' | 'waseet' | 'earlier';
  name: string;
  employment?: string;
  location?: string;
  /** The earlier group collects several companies and shows a year range instead of a duration. */
  earlier?: boolean;
  roles: readonly ExperienceRole[];
};

export const experience: readonly ExperienceGroup[] = [
  {
    id: 'innoscripta',
    name: 'innoscripta SE',
    employment: 'Full-time',
    location: 'Munich, Germany',
    roles: [
      {
        id: 'innoscripta-lead',
        title: 'Team Lead',
        start: '2026-01',
        mode: 'On-site',
        summary: 'Promoted from senior software engineer to lead the team.',
        bullets: [],
        skills: [
          'Multi-agent systems',
          'Model Context Protocol (MCP)',
          'Claude Agent SDK',
          'LangGraph',
          'PostgreSQL',
          'CI/CD',
          'Technical leadership',
        ],
      },
      {
        id: 'innoscripta-senior',
        title: 'Senior Software Engineer · GenAI',
        start: '2025-04',
        end: '2025-12',
        mode: 'Remote',
        summary:
          'Backend and GenAI engineering: agent workflows and retrieval-augmented generation (RAG).',
        bullets: [],
        skills: [
          'RAG',
          'Vector search (Qdrant)',
          'Embeddings',
          'LangGraph',
          'LangChain',
          'Generative AI',
        ],
      },
    ],
  },
  {
    id: 'waseet',
    name: 'Waseet.net',
    employment: 'Full-time',
    location: 'Cairo, Egypt',
    roles: [
      {
        id: 'waseet-senior',
        title: 'Senior Software Engineer',
        start: '2023-10',
        end: '2025-04',
        mode: 'On-site',
        bullets: [
          'Led the development of a scraping tool for large-scale data collection.',
          'Designed a RabbitMQ-based queue system for high-volume background work.',
          'Built Kafka pipelines to migrate data from Couchbase to MongoDB.',
          'Architected a multi-tenant admin dashboard with Filament.',
          'Built the APIs between services and hardened authentication against DDoS attacks.',
        ],
        skills: [
          'Microservices',
          'Event-driven architecture',
          'Apache Kafka',
          'RabbitMQ',
          'Data migration',
          'Multi-tenant SaaS',
          'MongoDB',
        ],
      },
    ],
  },
  {
    id: 'earlier',
    name: 'Earlier experience',
    earlier: true,
    roles: [
      {
        id: 'digital-roots',
        title: 'Software Developer',
        company: 'Digital Roots GTC',
        employment: 'Part-time',
        start: '2023-03',
        end: '2024-02',
        mode: 'Remote',
        summary: 'Modernized a legacy Laravel system and integrated several payment gateways.',
        bullets: [],
        skills: ['Payment gateway integration', 'Legacy modernization', 'Laravel'],
      },
      {
        id: 'cloudvests',
        title: 'Back End Developer',
        company: 'Cloudvests',
        employment: 'Contract',
        start: '2021-05',
        end: '2021-11',
        summary:
          'Built a system that scrapes auction data from several sources into one database, with filtering and a configurable dashboard.',
        bullets: [],
        skills: ['AWS Lambda', 'Serverless', 'Data pipelines', 'Docker'],
      },
      {
        id: 'freelance',
        title: 'Back End Developer',
        company: 'Freelance',
        employment: 'Freelance',
        start: '2020-03',
        end: '2021-10',
        summary:
          'Built Laravel dashboards with real-time notifications for clients in Saudi Arabia, Kuwait and Egypt.',
        bullets: [],
        skills: ['Real-time notifications', 'Laravel', 'MySQL'],
      },
    ],
  },
];

export const education: {
  school: string;
  degree: string;
  years: string;
  grade: string;
  note: string;
} = {
  school: 'Mansoura University',
  degree: 'BSc in Computer Science',
  years: '2017 – 2021',
  grade: 'Grade A',
  note: 'Specialised in bioinformatics and medical algorithms: noisy, high-dimensional data where the right answer is uncertain. That is where my instinct for evaluation comes from.',
};

export const volunteering: { role: string; organization: string; start: string; end: string } = {
  role: 'Backend Mentor',
  organization: 'CIS Team, Mansoura University',
  start: '2020-01',
  end: '2021-03',
};

/** The career start used for "years of experience". */
export const careerStart = '2020-03';

// Job titles, company names and skills stay in English in every language, the way people in
// the field write them. Only the descriptions are written for each language.
type RoleText = Partial<
  Pick<ExperienceRole, 'company' | 'employment' | 'location' | 'mode' | 'summary' | 'bullets'>
>;
type GroupText = Partial<Pick<ExperienceGroup, 'name' | 'employment' | 'location'>> & {
  roles: Record<string, RoleText>;
};
type Locale = Exclude<Language, 'en'>;

const msa: Record<ExperienceGroup['id'], GroupText> = {
  innoscripta: {
    employment: 'دوام كامل',
    location: 'ميونخ، ألمانيا',
    roles: {
      'innoscripta-lead': {
        mode: 'من المقر',
        summary: 'رُقّيت من Senior Software Engineer إلى Team Lead.',
      },
      'innoscripta-senior': {
        mode: 'عن بُعد',
        summary: 'عمل على الـ Backend والـ GenAI: الـ agent workflows والـ RAG.',
      },
    },
  },
  waseet: {
    employment: 'دوام كامل',
    location: 'القاهرة، مصر',
    roles: {
      'waseet-senior': {
        mode: 'من المقر',
        bullets: [
          'قدت تطوير أداة scraping لجمع البيانات على نطاق واسع.',
          'صمّمت نظام queues على RabbitMQ للمهام الخلفية عالية الحجم.',
          'بنيت Kafka pipelines لنقل البيانات من Couchbase إلى MongoDB.',
          'صمّمت dashboard إدارية multi-tenant باستخدام Filament.',
          'بنيت الـ APIs بين الخدمات، وحصّنت الـ authentication ضد هجمات DDoS.',
        ],
      },
    },
  },
  earlier: {
    name: 'خبرات سابقة',
    roles: {
      'digital-roots': {
        employment: 'دوام جزئي',
        mode: 'عن بُعد',
        summary: 'طوّرت نظام Laravel قديمًا وربطته بعدة payment gateways.',
      },
      cloudvests: {
        employment: 'عقد',
        summary:
          'بنيت نظامًا يجمع بيانات المزادات من عدة مصادر في قاعدة بيانات واحدة، مع فلاتر و dashboard قابلة للتخصيص.',
      },
      freelance: {
        company: 'عمل حر',
        employment: 'عمل حر',
        summary: 'بنيت dashboards بـ Laravel مع إشعارات real-time لعملاء في السعودية والكويت ومصر.',
      },
    },
  },
};

const translations: Record<Locale, Record<ExperienceGroup['id'], GroupText>> = {
  de: {
    innoscripta: {
      employment: 'Vollzeit',
      location: 'München, Deutschland',
      roles: {
        'innoscripta-lead': {
          mode: 'Vor Ort',
          summary: 'Vom Senior Software Engineer zum Teamlead befördert.',
        },
        'innoscripta-senior': {
          mode: 'Remote',
          summary: 'Backend- und GenAI-Engineering: Agent-Workflows und RAG.',
        },
      },
    },
    waseet: {
      employment: 'Vollzeit',
      location: 'Kairo, Ägypten',
      roles: {
        'waseet-senior': {
          mode: 'Vor Ort',
          bullets: [
            'Entwicklung eines Scraping-Tools für die Datenerfassung im großen Stil geleitet.',
            'Ein Queue-System auf Basis von RabbitMQ für große Mengen an Hintergrundjobs entworfen.',
            'Kafka-Pipelines für die Datenmigration von Couchbase zu MongoDB gebaut.',
            'Ein mandantenfähiges Admin-Dashboard mit Filament konzipiert.',
            'Die APIs zwischen den Services gebaut und die Authentifizierung gegen DDoS-Angriffe gehärtet.',
          ],
        },
      },
    },
    earlier: {
      name: 'Frühere Stationen',
      roles: {
        'digital-roots': {
          employment: 'Teilzeit',
          mode: 'Remote',
          summary: 'Ein Laravel-Altsystem modernisiert und mehrere Payment-Gateways angebunden.',
        },
        cloudvests: {
          employment: 'Freie Mitarbeit',
          summary:
            'Ein System gebaut, das Auktionsdaten aus mehreren Quellen in einer Datenbank zusammenführt, mit Filtern und konfigurierbarem Dashboard.',
        },
        freelance: {
          company: 'Freiberuflich',
          employment: 'Selbstständig',
          summary:
            'Laravel-Dashboards mit Echtzeit-Benachrichtigungen für Kunden in Saudi-Arabien, Kuwait und Ägypten gebaut.',
        },
      },
    },
  },
  ar: msa,
  'ar-gulf': {
    innoscripta: {
      employment: 'دوام كامل',
      location: 'ميونخ، ألمانيا',
      roles: {
        'innoscripta-lead': {
          mode: 'من المكتب',
          summary: 'ترقّيت من Senior Software Engineer إلى Team Lead.',
        },
        'innoscripta-senior': {
          mode: 'عن بُعد',
          summary: 'شغل باك إند و GenAI: الـ agent workflows والـ RAG.',
        },
      },
    },
    waseet: {
      employment: 'دوام كامل',
      location: 'القاهرة، مصر',
      roles: {
        'waseet-senior': {
          mode: 'من المكتب',
          bullets: [
            'قدت تطوير أداة scraping تجمع بيانات بكميات كبيرة.',
            'صمّمت نظام queues على RabbitMQ للمهام اللي تشتغل بالخلفية بأعداد كبيرة.',
            'سوّيت Kafka pipelines تنقل البيانات من Couchbase إلى MongoDB.',
            'صمّمت dashboard إدارية multi-tenant باستخدام Filament.',
            'سوّيت الـ APIs بين الخدمات، وأمّنت الـ authentication ضد هجمات الـ DDoS.',
          ],
        },
      },
    },
    earlier: {
      name: 'خبرات سابقة',
      roles: {
        'digital-roots': {
          employment: 'دوام جزئي',
          mode: 'عن بُعد',
          summary: 'طوّرت نظام Laravel قديم وربطته بأكثر من payment gateway.',
        },
        cloudvests: {
          employment: 'عقد',
          summary:
            'سوّيت نظام يجمع بيانات المزادات من أكثر من مصدر في قاعدة بيانات وحدة، مع فلاتر و dashboard تقدر تعدّلها على كيفك.',
        },
        freelance: {
          company: 'فريلانس',
          employment: 'فريلانس',
          summary:
            'سوّيت dashboards بـ Laravel فيها إشعارات real-time لعملاء في السعودية والكويت ومصر.',
        },
      },
    },
  },
  'ar-eg': {
    innoscripta: {
      employment: 'فول تايم',
      location: 'ميونخ، ألمانيا',
      roles: {
        'innoscripta-lead': {
          mode: 'من المكتب',
          summary: 'اترقّيت من Senior Software Engineer لـ Team Lead.',
        },
        'innoscripta-senior': {
          mode: 'ريموت',
          summary: 'شغل باك إند و GenAI: الـ agent workflows والـ RAG.',
        },
      },
    },
    waseet: {
      employment: 'فول تايم',
      location: 'القاهرة، مصر',
      roles: {
        'waseet-senior': {
          mode: 'من المكتب',
          bullets: [
            'مسكت تطوير أداة scraping بتجمع داتا بحجم كبير.',
            'صمّمت نظام queues على RabbitMQ للشغل اللي بيتعمل في الخلفية بأعداد كبيرة.',
            'عملت Kafka pipelines بتنقل الداتا من Couchbase لـ MongoDB.',
            'صمّمت dashboard للإدارة multi-tenant بـ Filament.',
            'عملت الـ APIs بين الخدمات، وأمّنت الـ authentication ضد هجمات الـ DDoS.',
          ],
        },
      },
    },
    earlier: {
      name: 'شغل قبل كده',
      roles: {
        'digital-roots': {
          employment: 'بارت تايم',
          mode: 'ريموت',
          summary: 'طوّرت سيستم Laravel قديم وربطته بكذا payment gateway.',
        },
        cloudvests: {
          employment: 'عقد',
          summary:
            'عملت سيستم بيجمع داتا المزادات من كذا مصدر في داتابيز واحدة، مع فلاتر و dashboard تتظبط حسب الحاجة.',
        },
        freelance: {
          company: 'فريلانس',
          employment: 'فريلانس',
          summary:
            'عملت dashboards بـ Laravel فيها notifications لايف لعملاء في السعودية والكويت ومصر.',
        },
      },
    },
  },
};

export function getExperience(lang: Language): readonly ExperienceGroup[] {
  if (lang === 'en') return experience;
  return experience.map((group) => {
    const { roles: roleText, ...groupText } = translations[lang][group.id];
    return {
      ...group,
      ...groupText,
      roles: group.roles.map((role) => ({ ...role, ...roleText[role.id] })),
    };
  });
}

const educationMsa: Partial<typeof education> = {
  school: 'جامعة المنصورة',
  degree: 'بكالوريوس علوم الحاسب',
  grade: 'تقدير A',
  note: 'تخصصت في الـ bioinformatics والخوارزميات الطبية: بيانات كثيرة الـ noise ومتعددة الأبعاد، والإجابة الصحيحة فيها غير مؤكدة. ومن هناك جاء اهتمامي بالـ evaluation.',
};

const educationText: Record<Locale, Partial<typeof education>> = {
  de: {
    school: 'Universität Mansoura',
    degree: 'B.Sc. Informatik',
    grade: 'Note A',
    note: 'Schwerpunkt Bioinformatik und medizinische Algorithmen: verrauschte, hochdimensionale Daten, bei denen die richtige Antwort nie sicher ist. Daher kommt mein Gespür für Evaluation.',
  },
  ar: educationMsa,
  'ar-gulf': {
    ...educationMsa,
    note: 'تخصصت في الـ bioinformatics والخوارزميات الطبية: بيانات فيها noise كثير وأبعاد كثيرة، والإجابة الصح فيها مو مضمونة. ومن هنا جاني اهتمامي بالـ evaluation.',
  },
  'ar-eg': {
    ...educationMsa,
    note: 'اتخصصت في الـ bioinformatics والخوارزميات الطبية: داتا مليانة noise وأبعاد كتير، والإجابة الصح فيها مش مضمونة. ومن هنا جالي اهتمامي بالـ evaluation.',
  },
};

const volunteeringMsa: Partial<typeof volunteering> = {
  role: 'Backend Mentor',
  organization: 'فريق CIS، جامعة المنصورة',
};

const volunteeringText: Record<Locale, Partial<typeof volunteering>> = {
  de: { organization: 'CIS Team, Universität Mansoura' },
  ar: volunteeringMsa,
  'ar-gulf': volunteeringMsa,
  'ar-eg': volunteeringMsa,
};

export function getEducation(lang: Language): typeof education {
  return lang === 'en' ? education : { ...education, ...educationText[lang] };
}

export function getVolunteering(lang: Language): typeof volunteering {
  return lang === 'en' ? volunteering : { ...volunteering, ...volunteeringText[lang] };
}
