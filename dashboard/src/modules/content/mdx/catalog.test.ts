import { describe, expect, it } from 'vitest';
import { catalog } from './catalog';
import { ARTICLE_COMPONENTS } from './components';

describe('component catalog', () => {
  it('offers exactly the site’s article components', () => {
    expect(catalog.map((c) => c.name).sort()).toEqual([...ARTICLE_COMPONENTS].sort());
  });

  it('gives every component a snippet for itself with somewhere to type', () => {
    for (const entry of catalog) {
      expect(entry.snippet.startsWith(`<${entry.name}`), entry.name).toBe(true);
      expect(entry.snippet, entry.name).toMatch(/\$\{\d+(:[^}]*)?\}/);
      expect(entry.description.length, entry.name).toBeGreaterThan(10);
    }
  });
});
