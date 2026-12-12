import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import './generate-brand-assets.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const brand = JSON.parse(await readFile(join(root, 'src/data/brand.json'), 'utf8'));
const theme = JSON.parse(await readFile(join(root, 'src/data/theme.json'), 'utf8'));
const colors = theme.light;
if (!colors || typeof colors !== 'object') {
  throw new Error('The light theme is missing');
}
const names = Object.keys(colors);
for (const mode of ['light', 'dark']) {
  if (!theme[mode] || names.join(',') !== Object.keys(theme[mode]).join(',')) {
    throw new Error(`The ${mode} theme must define the same tokens in the same order`);
  }
  for (const [name, value] of Object.entries(theme[mode])) {
    if (!/^[a-z-]+$/.test(name) || !/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(value)) {
      throw new Error(`Invalid ${mode} theme color: ${name}`);
    }
  }
}

const tokens = [
  ':root {',
  ...Object.entries(colors).map(([name, value]) => `  --${name}: ${value};`),
  `  --font-sans: ${brand.fonts.sans};`,
  `  --font-display: ${brand.fonts.sans};`,
  `  --font-mono: ${brand.fonts.mono};`,
  '}',
  '',
  ":root[data-theme='dark'] {",
  ...Object.entries(theme.dark).map(([name, value]) => `  --${name}: ${value};`),
  '}',
  '',
].join('\n');
await writeFile(join(root, 'src/styles/theme-tokens.css'), tokens);

const coverDir = join(root, 'public/images/blog');
await mkdir(coverDir, { recursive: true });

function editorMotif() {
  return `
    <rect x="147" y="203" width="266" height="307" rx="13" fill="${colors.mint}" stroke="${colors.ink}" stroke-width="5"/>
    <rect x="183" y="246" width="179" height="16" rx="8" fill="${colors.ink}"/>
    <path d="M183 294h190M183 326h161M183 358h185M183 390h147M183 422h178" stroke="${colors.ink}" stroke-width="10" stroke-linecap="round" opacity=".65"/>
    <rect x="443" y="203" width="314" height="307" rx="13" fill="${colors.ink}"/>
    <path d="M481 254h107M481 292h193M481 330h151M481 368h213M481 406h116M481 444h171" stroke="${colors.paper}" stroke-width="12" stroke-linecap="round" opacity=".88"/>
    <path d="M481 254h74M481 330h65M481 406h58" stroke="${colors.coral}" stroke-width="12" stroke-linecap="round"/>
    <rect x="787" y="203" width="266" height="307" rx="13" fill="${colors.lilac}" stroke="${colors.ink}" stroke-width="5"/>
    <path d="M821 464h198M821 464V257" fill="none" stroke="${colors.ink}" stroke-width="5"/>
    <rect x="846" y="373" width="35" height="91" rx="3" fill="${colors.coral}" stroke="${colors.ink}" stroke-width="3"/>
    <rect x="912" y="327" width="35" height="137" rx="3" fill="${colors.yellow}" stroke="${colors.ink}" stroke-width="3"/>
    <rect x="978" y="278" width="35" height="186" rx="3" fill="${colors.mint}" stroke="${colors.ink}" stroke-width="3"/>`;
}

function boundaryMotif() {
  return `
    <rect x="136" y="211" width="237" height="277" rx="18" fill="${colors.blue}" stroke="${colors.ink}" stroke-width="5"/>
    <circle cx="254" cy="309" r="49" fill="${colors.surface}" stroke="${colors.ink}" stroke-width="5"/>
    <path d="M226 310h56m-28-28v56" stroke="${colors.ink}" stroke-width="8" stroke-linecap="round"/>
    <path d="M180 411h149" stroke="${colors.ink}" stroke-width="12" stroke-linecap="round" opacity=".65"/>
    <path d="M374 349h109m-17-18 18 18-18 18" fill="none" stroke="${colors.ink}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="483" y="177" width="244" height="345" rx="18" fill="${colors.yellow}" stroke="${colors.ink}" stroke-width="5"/>
    <rect x="534" y="234" width="142" height="142" rx="18" fill="${colors.surface}" stroke="${colors.ink}" stroke-width="5"/>
    <path d="m565 303 28 29 52-60" fill="none" stroke="${colors.ink}" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M531 431h148m-148 27h100" stroke="${colors.ink}" stroke-width="12" stroke-linecap="round" opacity=".65"/>
    <path d="M727 349h109m-17-18 18 18-18 18" fill="none" stroke="${colors.ink}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="837" y="211" width="237" height="277" rx="18" fill="${colors.coral}" stroke="${colors.ink}" stroke-width="5"/>
    <circle cx="955" cy="309" r="49" fill="${colors.surface}" stroke="${colors.ink}" stroke-width="5"/>
    <path d="m928 310 18 18 36-42" fill="none" stroke="${colors.ink}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M883 411h149" stroke="${colors.ink}" stroke-width="12" stroke-linecap="round" opacity=".65"/>`;
}

const motifs = { editor: editorMotif, boundary: boundaryMotif };
const coverAccents = new Set(['yellow', 'coral', 'mint', 'lilac', 'blue']);
for (const cover of brand.covers) {
  if (!/^[a-z0-9-]+$/.test(cover.slug) || !motifs[cover.motif] || !coverAccents.has(cover.accent)) {
    throw new Error(`Invalid cover definition: ${cover.slug}`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675" role="img" aria-label="Branded technical illustration">
  <defs><pattern id="dots" width="23" height="23" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" fill="${colors.line}"/></pattern></defs>
  <rect width="1200" height="675" fill="${colors.paper}"/>
  <rect width="1200" height="675" fill="url(#dots)" opacity=".6"/>
  <rect x="89" y="103" width="1020" height="488" rx="17" fill="${colors.ink}"/>
  <rect x="77" y="91" width="1020" height="488" rx="17" fill="${colors.surface}" stroke="${colors.ink}" stroke-width="5"/>
  <rect x="77" y="91" width="1020" height="72" rx="17" fill="${colors[cover.accent]}" stroke="${colors.ink}" stroke-width="5"/>
  <path d="M77 163h1020" stroke="${colors.ink}" stroke-width="5"/>
  <circle cx="122" cy="126" r="10" fill="${colors.coral}" stroke="${colors.ink}" stroke-width="3"/>
  <circle cx="157" cy="126" r="10" fill="${colors.mint}" stroke="${colors.ink}" stroke-width="3"/>
  <circle cx="192" cy="126" r="10" fill="${colors.lilac}" stroke="${colors.ink}" stroke-width="3"/>
  ${motifs[cover.motif]()}
  </svg>`;
  await writeFile(join(coverDir, `${cover.slug}.svg`), svg);
  await sharp(Buffer.from(svg))
    .resize(1200, 630, { fit: 'cover' })
    .png()
    .toFile(join(coverDir, `${cover.slug}.png`));
}
