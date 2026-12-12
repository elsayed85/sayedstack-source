/** Content's slug rule (content/src/content/posts/domain/rules.py): lowercase Latin letters, digits, single hyphens. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUG = 80;
/** The site's listing routes under /blog/ (ADR 0014); Content refuses them as post slugs. */
export const RESERVED_SLUGS = new Set([
  'articles',
  'notes',
  'snippets',
  'talks',
  'links',
  'topics',
  'series',
]);

const SPECIAL: Record<string, string> = { ß: 'ss', æ: 'ae', ø: 'o', œ: 'oe', ł: 'l', đ: 'd', þ: 'th' };

export function slugify(title: string): string {
  const latin = title
    .toLowerCase()
    .replace(/[ßæøœłđþ]/g, (c) => SPECIAL[c] ?? c)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return latin.slice(0, MAX_SLUG).replace(/-+$/, '');
}

export function isValidSlug(slug: string): boolean {
  return SLUG.test(slug) && slug.length <= MAX_SLUG && !RESERVED_SLUGS.has(slug);
}

export function slugProblem(slug: string): string | null {
  if (!slug) return 'Write the slug in Latin letters, for example "intro-to-mcp".';
  if (!SLUG.test(slug)) return 'Use lowercase letters, digits and single hyphens.';
  if (slug.length > MAX_SLUG) return `At most ${MAX_SLUG} characters.`;
  if (RESERVED_SLUGS.has(slug)) return `"${slug}" is a listing page on the site. Pick another slug.`;
  return null;
}
