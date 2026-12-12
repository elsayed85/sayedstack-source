import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as fontkit from 'fontkit';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const font = fontkit.create(await readFile(join(root, 'src/assets/space-grotesk.woff2')));
const ink = '#24211f',
  paper = '#f8f5ef',
  muted = '#5e5952',
  yellow = '#f6d36e',
  mint = '#c9e9dc';
function text(value, x, y, size, weight = 700, fill = ink) {
  const face = font.getVariation({ wght: weight });
  const run = face.layout(value);
  const scale = size / face.unitsPerEm;
  let cursor = 0;
  const paths = run.glyphs.map((glyph, index) => {
    const pos = run.positions[index];
    const gx = x + (cursor + pos.xOffset) * scale;
    const gy = y - pos.yOffset * scale;
    cursor += pos.xAdvance;
    return `<path d="${glyph.path.toSVG()}" transform="translate(${gx} ${gy}) scale(${scale} ${-scale})"/>`;
  });
  if (x + cursor * scale > 1140) throw new Error(`Social card text overflows: ${value}`);
  return `<g fill="${fill}">${paths.join('')}</g>`;
}
const avatar = await sharp(join(root, 'src/assets/social-avatar.png'))
  .trim()
  .resize({ width: 290 })
  .png()
  .toBuffer();
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs><pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" fill="#c8beb1"/></pattern></defs>
  <rect width="1200" height="630" fill="${paper}"/>
  <rect width="1200" height="630" fill="url(#dots)" opacity=".65"/>
  <path d="M64 153h1072" stroke="#c8beb1" stroke-width="2"/>
  ${text('ASK SAYED', 64, 91, 36)}
  ${text('With Elsayed Abdulrahman', 64, 128, 24, 500, muted)}
  ${text('A question. A conversation.', 830, 98, 21, 500, muted)}
  <rect x="55" y="354" width="470" height="70" fill="${mint}" transform="rotate(-1 290 387)"/>
  ${text('Stuck on AI', 64, 248, 88)}
  ${text('or backend?', 64, 333, 88)}
  ${text('Ask Sayed.', 64, 418, 88)}
  ${text('Public questions. Private conversations. Work.', 67, 476, 26, 500, muted)}
  <path d="M819 200h277q30 0 30 30v218q0 30-30 30h-41l-53 39v-39H819q-30 0-30-30V230q0-30 30-30Z" fill="${ink}"/>
  <path d="M809 190h277q30 0 30 30v218q0 30-30 30h-41l-53 39v-39H809q-30 0-30-30V220q0-30 30-30Z" fill="${yellow}" stroke="${ink}" stroke-width="3"/>
  <image x="801" y="202" width="290" height="261" href="data:image/png;base64,${avatar.toString('base64')}"/>
  <circle cx="1094" cy="194" r="43" fill="${paper}" stroke="${ink}" stroke-width="3"/>
  ${text('?', 1077, 218, 64)}
  <rect x="64" y="528" width="334" height="54" rx="9" fill="${ink}"/>
  ${text('Start a conversation', 85, 563, 25, 700, paper)}
  <path d="M364 560l14-14m-14 0h14v14" stroke="${yellow}" stroke-width="3" fill="none"/>
  ${text('ask.sayedstack.com', 862, 566, 25, 600)}
</svg>`;
const output = join(root, 'public/social');
await mkdir(output, { recursive: true });
await writeFile(join(output, 'ask-sayed-v1.svg'), svg);
await sharp(Buffer.from(svg)).png().toFile(join(output, 'ask-sayed-v1.png'));
