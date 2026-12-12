import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'public');
const brandDir = join(publicDir, 'brand');
const component = await readFile(join(root, 'src/components/BrandAvatar.astro'), 'utf8');
const theme = JSON.parse(await readFile(join(root, 'src/data/theme.json'), 'utf8'));
const colors = theme.light;
const spaceGroteskData = await readFile(
  join(
    root,
    'node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2',
  ),
);
const spaceGrotesk = fontkit.create(spaceGroteskData);

function textPath(text, { x, y, size, weight, fill, letterSpacing = 0 }) {
  const font = spaceGrotesk.getVariation({ wght: weight });
  const run = font.layout(text);
  const scale = size / font.unitsPerEm;
  let cursor = 0;
  const paths = run.glyphs.map((glyph, index) => {
    const position = run.positions[index];
    const glyphX = x + (cursor + position.xOffset) * scale + index * letterSpacing;
    const glyphY = y - position.yOffset * scale;
    cursor += position.xAdvance;
    const path = glyph.path.toSVG();
    return path
      ? `<path d="${path}" transform="translate(${glyphX} ${glyphY}) scale(${scale} ${-scale})"/>`
      : '';
  });
  return `<g fill="${fill}">${paths.join('')}</g>`;
}

await mkdir(brandDir, { recursive: true });

const start = component.indexOf('<svg');
const end = component.lastIndexOf('</svg>') + '</svg>'.length;
if (start < 0 || end < 0) throw new Error('BrandAvatar.astro does not contain an SVG');

const avatarBody = component
  .slice(start, end)
  .replace(/<svg[\s\S]*?>/, '')
  .replace('</svg>', '')
  .replace('id={lensesId}', 'id="brand-assets-lenses"')
  .replace('clip-path={`url(#${lensesId})`}', 'clip-path="url(#brand-assets-lenses)"')
  .replace(/\s*<g class="brand-avatar-glint"[\s\S]*?<\/g>/, '')
  .replace(/\s*<g class="brand-avatar-signal"[\s\S]*?<\/g>/, '');

const avatarStyles = `
  .avatar-ink{fill:${colors.ink}}
  .avatar-paper{fill:${colors.paper}}
  `;

const avatarSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="240 280 840 820" role="img" aria-labelledby="title desc">
  <title id="title">Sayed illustrated avatar</title>
  <desc id="desc">Hand-drawn avatar logo with glasses, pencil and an AI signal.</desc>
  <style>${avatarStyles}</style>${avatarBody}
</svg>`;

await writeFile(join(brandDir, 'sayed-avatar.svg'), avatarSvg);

const nestedAvatar = ({
  x,
  y,
  size,
}) => `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="240 280 840 820">
  <style>${avatarStyles}</style>${avatarBody}
</svg>`;

const iconSvg = (
  size,
) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="${colors.yellow}"/>
  <circle cx="256" cy="256" r="216" fill="${colors.paper}" stroke="${colors.ink}" stroke-width="18"/>
  ${nestedAvatar({ x: 42, y: 42, size: 428 })}
</svg>`;

await writeFile(join(publicDir, 'favicon.svg'), iconSvg(512));
await sharp(Buffer.from(iconSvg(128)))
  .png()
  .resize(128, 128)
  .toFile(join(publicDir, 'favicon.png'));
await sharp(Buffer.from(iconSvg(180)))
  .png()
  .resize(180, 180)
  .toFile(join(publicDir, 'apple-touch-icon.png'));
await sharp(Buffer.from(iconSvg(192)))
  .png()
  .resize(192, 192)
  .toFile(join(brandDir, 'icon-192.png'));
await sharp(Buffer.from(iconSvg(512)))
  .png()
  .resize(512, 512)
  .toFile(join(brandDir, 'icon-512.png'));

const socialAvatar = await sharp(
  join(root, 'design/notion-face/generated/social-profile-v2/social-profile-v2.png'),
)
  .trim()
  .resize({ width: 310 })
  .png()
  .toBuffer();
const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.4" fill="${colors.line}"/>
    </pattern>
  </defs>
  <rect width="1200" height="630" fill="${colors.paper}"/>
  <rect width="1200" height="630" fill="url(#dots)" opacity=".72"/>
  <path d="M64 153h1072" stroke="${colors.line}" stroke-width="2"/>
  ${textPath('ELSAYED ABDULRAHMAN', { x: 64, y: 88, size: 25, weight: 700, fill: colors.ink, letterSpacing: 1 })}
  ${textPath('AI Engineer & Team Lead', { x: 64, y: 125, size: 24, weight: 500, fill: colors.muted })}
  ${textPath('SayedStack', { x: 960, y: 100, size: 29, weight: 700, fill: colors.ink })}
  <rect x="55" y="354" width="704" height="67" fill="${colors.yellow}" transform="rotate(-1 407 387)"/>
  ${textPath('Build AI systems.', { x: 64, y: 246, size: 79, weight: 700, fill: colors.ink })}
  ${textPath('Think like a', { x: 64, y: 330, size: 79, weight: 700, fill: colors.ink })}
  ${textPath('backend engineer.', { x: 64, y: 414, size: 79, weight: 700, fill: colors.ink })}
  ${textPath('Architecture, code & lessons from my work.', { x: 67, y: 472, size: 27, weight: 500, fill: colors.muted })}
  <rect x="827" y="204" width="309" height="293" rx="24" fill="${colors.ink}"/>
  <rect x="817" y="194" width="309" height="293" rx="24" fill="${colors.mint}" stroke="${colors.ink}" stroke-width="3"/>
  <image x="816" y="196" width="310" height="287" href="data:image/png;base64,${socialAvatar.toString('base64')}"/>
  <rect x="868" y="465" width="212" height="42" rx="8" fill="${colors.surface}" stroke="${colors.ink}" stroke-width="2"/>
  ${textPath('AGENTS · RAG · SYSTEMS', { x: 886, y: 492, size: 16, weight: 700, fill: colors.ink })}
  <rect x="64" y="525" width="397" height="54" rx="9" fill="${colors.ink}"/>
  ${textPath('Explore the work & writing', { x: 86, y: 560, size: 25, weight: 700, fill: colors.paper })}
  <path d="M426 557l14-14m-14 0h14v14" stroke="${colors.yellow}" stroke-width="3" fill="none"/>
  ${textPath('sayedstack.com', { x: 909, y: 566, size: 25, weight: 600, fill: colors.ink })}
</svg>`;

await writeFile(join(brandDir, 'social-cover.svg'), ogSvg);
const socialCover = await sharp(Buffer.from(ogSvg)).png().toBuffer();
await Promise.all([
  writeFile(join(publicDir, 'og.png'), socialCover),
  writeFile(join(brandDir, 'elsayed-abdulrahman-social-card-v1.png'), socialCover),
  writeFile(join(brandDir, 'elsayed-abdulrahman-social-card-v2.png'), socialCover),
]);
