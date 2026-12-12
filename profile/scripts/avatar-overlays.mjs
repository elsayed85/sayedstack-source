import { createRequire } from 'node:module';

const loadPackage = createRequire(import.meta.url);
const phosphor = loadPackage('@iconify-json/ph/icons.json');
const ink = '#0e1111';
const paper = '#fdfdfd';

function icon(name, x, y, size, options = {}) {
  const source = phosphor.icons[name];
  if (!source) throw new Error(`Missing Phosphor icon: ${name}`);
  const scale = size / 256;
  const rotation = options.rotate ? ` rotate(${options.rotate} 128 128)` : '';
  return `<g transform="translate(${x} ${y}) scale(${scale})${rotation}" color="${options.color ?? ink}">${source.body}</g>`;
}

const designs = {
  ai: () => `
    <path d="M600 350V205" fill="none" stroke="${ink}" stroke-width="20" stroke-linecap="round"/>
    <circle cx="600" cy="172" r="31" fill="${paper}" stroke="${ink}" stroke-width="18"/>
    <path d="M600 235h92v-54M600 270H508v-58" fill="none" stroke="${ink}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="692" cy="164" r="18" fill="${ink}"/><circle cx="508" cy="195" r="18" fill="${ink}"/>
    ${icon('sparkle-bold', 800, 250, 120)}
  `,
  agents: () => `
    <path d="M211 575C151 320 394 145 637 181c174 26 320 146 350 324" fill="none" stroke="${ink}" stroke-width="14" stroke-linecap="round" stroke-dasharray="18 28"/>
    <path d="M171 682c-21 195 122 344 314 384M1019 638c35 177-64 341-232 407" fill="none" stroke="${ink}" stroke-width="14" stroke-linecap="round"/>
    <circle cx="213" cy="575" r="30" fill="${paper}" stroke="${ink}" stroke-width="16"/><circle cx="987" cy="505" r="30" fill="${paper}" stroke="${ink}" stroke-width="16"/><circle cx="485" cy="1066" r="30" fill="${paper}" stroke="${ink}" stroke-width="16"/><circle cx="787" cy="1045" r="30" fill="${paper}" stroke="${ink}" stroke-width="16"/>
    ${icon('robot-bold', 850, 205, 145)}
  `,
  code: () => `
    <path d="M250 485L135 620l115 135M950 485l115 135-115 135" fill="none" stroke="${ink}" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M655 210L545 355" fill="none" stroke="${ink}" stroke-width="18" stroke-linecap="round"/>
  `,
  terminal: () => `
    <path d="M426 666l58 44-58 44M504 760h62M660 666l58 44-58 44M738 760h62" fill="none" stroke="${ink}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M356 620h490" fill="none" stroke="${ink}" stroke-width="9" stroke-dasharray="14 18"/>
  `,
  cpu: () => `
    <path d="M430 385h340v190H430z" fill="${paper}" stroke="${ink}" stroke-width="18" stroke-linejoin="round"/>
    <path d="M470 435h80v80h-80zM650 435h80v80h-80zM430 425H370M430 475H350M430 525H380M770 425h60M770 475h80M770 525h50" fill="none" stroke="${ink}" stroke-width="15" stroke-linecap="round"/>
    <circle cx="350" cy="475" r="16" fill="${ink}"/><circle cx="850" cy="475" r="16" fill="${ink}"/>
  `,
  brain: () => `
    ${icon('brain-bold', 490, 150, 220)}
    <path d="M340 310c-95-85-188-28-208 58M860 310c95-85 188-28 208 58" fill="none" stroke="${ink}" stroke-width="16" stroke-linecap="round" stroke-dasharray="22 22"/>
    <circle cx="130" cy="382" r="20" fill="${ink}"/><circle cx="1070" cy="382" r="20" fill="${ink}"/>
  `,
  cloud: () => `
    ${icon('cloud-bold', 120, 245, 260)}
    <circle cx="396" cy="493" r="25" fill="${paper}" stroke="${ink}" stroke-width="14"/>
    <circle cx="452" cy="548" r="17" fill="${paper}" stroke="${ink}" stroke-width="12"/>
  `,
  database: () => `
    ${icon('database-bold', 80, 760, 230)}
    <path d="M300 875C385 895 420 925 454 982" fill="none" stroke="${ink}" stroke-width="16" stroke-linecap="round" stroke-dasharray="18 20"/>
    <circle cx="459" cy="992" r="19" fill="${ink}"/>
  `,
  debug: () => `
    ${icon('bug-droid-bold', 850, 340, 190, { rotate: 8 })}
    <path d="M805 505c-55 16-87 49-101 102" fill="none" stroke="${ink}" stroke-width="15" stroke-linecap="round" stroke-dasharray="14 18"/>
  `,
  launch: () => `
    <path d="M155 805C84 538 215 276 465 178" fill="none" stroke="${ink}" stroke-width="18" stroke-linecap="round" stroke-dasharray="24 22"/>
    ${icon('rocket-launch-bold', 760, 175, 250, { rotate: -12 })}
    <path d="M839 396c-54 58-105 91-169 112" fill="none" stroke="${ink}" stroke-width="17" stroke-linecap="round"/>
  `,
  audio: () => `
    <path d="M300 696v-92c0-192 134-318 300-318s300 126 300 318v92" fill="none" stroke="${ink}" stroke-width="34" stroke-linecap="round"/>
    <rect x="255" y="650" width="95" height="195" rx="44" fill="${paper}" stroke="${ink}" stroke-width="24"/>
    <rect x="850" y="650" width="95" height="195" rx="44" fill="${paper}" stroke="${ink}" stroke-width="24"/>
    <path d="M945 805c0 92-63 143-153 143h-78" fill="none" stroke="${ink}" stroke-width="22" stroke-linecap="round"/>
    <circle cx="688" cy="948" r="24" fill="${ink}"/>
  `,
  idea: () => `
    <path d="M346 310c-64-74-71-164-16-227M854 310c64-74 71-164 16-227M600 254V75" fill="none" stroke="${ink}" stroke-width="20" stroke-linecap="round"/>
    <path d="M506 358c0-52 42-94 94-94s94 42 94 94c0 37-19 60-44 82-18 16-25 33-25 55h-50c0-22-7-39-25-55-25-22-44-45-44-82Z" fill="${paper}" stroke="${ink}" stroke-width="18" stroke-linejoin="round"/>
    <path d="M570 527h60" stroke="${ink}" stroke-width="18" stroke-linecap="round"/>
  `,
  cursor: () => `
    ${icon('cursor-click-bold', 930, 770, 190, { rotate: -8 })}
    <rect x="900" y="744" width="27" height="27" fill="${ink}"/><rect x="849" y="699" width="20" height="20" fill="${ink}"/><rect x="805" y="664" width="14" height="14" fill="${ink}"/>
  `,
  git: () => `
    <path d="M174 815V420c0-62 50-112 112-112h80M174 640h165c62 0 112-50 112-112V390" fill="none" stroke="${ink}" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="174" cy="843" r="34" fill="${paper}" stroke="${ink}" stroke-width="18"/><circle cx="366" cy="308" r="34" fill="${paper}" stroke="${ink}" stroke-width="18"/><circle cx="451" cy="362" r="34" fill="${paper}" stroke="${ink}" stroke-width="18"/>
  `,
  magic: () => `
    ${icon('magic-wand-bold', 905, 785, 220, { rotate: -10 })}
    ${icon('sparkle-bold', 135, 250, 150)}
    <path d="M300 365c91-55 170-66 250-38" fill="none" stroke="${ink}" stroke-width="15" stroke-linecap="round" stroke-dasharray="20 22"/>
  `,
};

export const avatarOverlayNames = Object.freeze(Object.keys(designs));

export function createAvatarOverlaySvg(name) {
  const design = designs[name];
  if (!design) throw new Error(`Unknown avatar overlay: ${name}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200">${design()}</svg>`;
}
