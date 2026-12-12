import brand from './brand.json';
import { identity } from './identity';

export const site = {
  name: identity.name,
  shortName: identity.shortName,
  email: identity.email,
  description:
    'Elsayed Abdulrahman is a Senior AI Engineer and Team Lead in Munich. Experience in backend systems and AI agents, and writing about LLMs, MCP, RAG and evaluation.',
  assets: brand.assets,
  resume: identity.resume,
  socials: [
    { label: 'GitHub', href: identity.github, icon: '/icons/github.svg' },
    {
      label: 'LinkedIn',
      href: identity.linkedin,
      icon: '/icons/linkedin.svg',
    },
    { label: 'Email', href: `mailto:${identity.email}`, icon: '/icons/envelope.svg' },
  ],
} as const;

export const navigation = [
  { key: 'home', href: '/' },
  { key: 'experience', href: '/experience' },
  { key: 'blog', href: '/blog' },
] as const;
