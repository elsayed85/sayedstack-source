import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

type Theme = Record<string, string>;

const themes = JSON.parse(
  await readFile(new URL('../src/data/theme.json', import.meta.url), 'utf8'),
) as Record<'light' | 'dark', Theme>;

function luminance(hex: string) {
  const channels = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function contrast(first: string, second: string) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

function composite(foreground: string, background: string) {
  const alpha = parseInt(foreground.slice(7, 9), 16) / 255;
  const channel = (offset: number) => {
    const front = parseInt(foreground.slice(offset, offset + 2), 16);
    const back = parseInt(background.slice(offset, offset + 2), 16);
    return Math.round(front * alpha + back * (1 - alpha))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

for (const [mode, theme] of Object.entries(themes)) {
  test(`${mode} theme keeps text readable across its main surfaces`, () => {
    for (const surface of [
      'paper',
      'paper-deep',
      'surface',
      'yellow',
      'coral',
      'mint',
      'lilac',
      'blue',
    ]) {
      assert.ok(contrast(theme.ink, theme[surface]) >= 4.5, `${mode} ink on ${surface}`);
    }
    for (const surface of ['paper', 'paper-deep', 'surface']) {
      assert.ok(contrast(theme.muted, theme[surface]) >= 4.5, `${mode} muted on ${surface}`);
    }
    assert.ok(contrast(theme['accent-text'], theme.paper) >= 4.5, `${mode} accent text`);
    assert.ok(contrast(theme['action-text'], theme.action) >= 4.5, `${mode} action text`);
    assert.ok(contrast(theme['code-text'], theme['code-surface']) >= 4.5, `${mode} code text`);
    assert.ok(
      contrast(composite(theme['tagline-idle'], theme.mint), theme.mint) >= 4.5,
      `${mode} animated tagline`,
    );
  });
}
