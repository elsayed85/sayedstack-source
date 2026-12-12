import { describe, expect, it } from 'vitest';
import { isValidSlug, slugify } from './slug';

describe('slugify', () => {
  it.each([
    ['Hello, MCP World!', 'hello-mcp-world'],
    ['  Agents   & tools  ', 'agents-tools'],
    ['Über Größe', 'uber-grosse'],
    ['Crème brûlée 2.0', 'creme-brulee-2-0'],
    ['--a--b--', 'a-b'],
  ])('%j → %j', (title, slug) => {
    expect(slugify(title)).toBe(slug);
  });

  it('gives an empty slug when no Latin letters or digits remain', () => {
    expect(slugify('مرحبا بالعالم')).toBe('');
  });

  it('keeps Latin words from a mixed title', () => {
    expect(slugify('مقدمة إلى MCP')).toBe('mcp');
  });

  it('stops at 80 characters without a trailing hyphen', () => {
    const slug = slugify('word '.repeat(40));
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith('-')).toBe(false);
  });
});

describe('isValidSlug', () => {
  it('matches Content’s rule and refuses the site’s listing names', () => {
    expect(isValidSlug('mcp-intro')).toBe(true);
    expect(isValidSlug('MCP')).toBe(false);
    expect(isValidSlug('a--b')).toBe(false);
    expect(isValidSlug('')).toBe(false);
    expect(isValidSlug('series')).toBe(false);
  });
});
