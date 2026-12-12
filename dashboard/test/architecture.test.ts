/**
 * Module boundaries (ADR 0016): modules use only the shell's public barrel and their own folder; they never
 * import each other or the app. The shell never imports the app or a module.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', 'src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts') ? [path] : [];
  });
}

function imports(path: string): string[] {
  const text = readFileSync(path, 'utf8');
  return [...text.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)].map((m) => m[1] ?? '');
}

/** Resolves relative imports to `@/...` form so one rule covers both spellings. */
function normalise(from: string, spec: string): string {
  if (!spec.startsWith('.')) return spec;
  const target = relative(SRC, join(from, '..', spec))
    .split('\\')
    .join('/');
  return `@/${target}`;
}

const all = files(SRC).map((path) => ({
  file: relative(SRC, path).split('\\').join('/'),
  imports: imports(path).map((spec) => normalise(path, spec)),
}));

describe('module boundaries', () => {
  it('finds the source files', () => {
    expect(all.length).toBeGreaterThan(5);
  });

  it('modules import only the shell barrel and their own folder', () => {
    const violations = all
      .filter((f) => f.file.startsWith('modules/'))
      .flatMap((f) => {
        const own = `@/modules/${f.file.split('/')[1]}`;
        return f.imports
          .filter((spec) => spec.startsWith('@/'))
          .filter((spec) => !(spec === '@/shell' || spec === own || spec.startsWith(`${own}/`)))
          .map((spec) => `${f.file} imports ${spec}`);
      });
    expect(violations).toEqual([]);
  });

  it('the shell never imports the app or a module', () => {
    const violations = all
      .filter((f) => f.file.startsWith('shell/'))
      .flatMap((f) =>
        f.imports
          .filter((spec) => spec.startsWith('@/app') || spec.startsWith('@/modules'))
          .map((spec) => `${f.file} imports ${spec}`),
      );
    expect(violations).toEqual([]);
  });
});
