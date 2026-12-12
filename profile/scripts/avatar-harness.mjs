#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { avatarOverlayNames, createAvatarOverlaySvg } from './avatar-overlays.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const avatarRoot = join(repoRoot, 'design', 'notion-face');
const partsRoot = join(avatarRoot, 'variant-parts');
const generatedRoot = join(avatarRoot, 'generated');
const vectorizerRoot = join(repoRoot, '.avatar-tools', 'python');
const vectorizerScript = join(repoRoot, 'scripts', 'vectorize-avatar.py');

// These traits define the person and are intentionally not CLI-overridable.
const identity = Object.freeze({ skintone: 1, nose: 69 });
const base = Object.freeze({
  ...identity,
  hair: 300,
  mouth: 88,
  eyewear: 3,
  eyes: 28,
  accessory: 3,
  brows: 7,
});

const allowed = Object.freeze({
  eyes: [
    1, 2, 3, 4, 5, 8, 9, 11, 12, 14, 16, 17, 18, 19, 20, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32,
    33, 34, 35, 36, 37, 38, 53, 54, 55, 56, 57, 58, 59, 60,
  ],
  brows: [
    1, 4, 7, 9, 10, 11, 12, 13, 17, 18, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 34, 35,
    36, 37, 38, 39, 44, 46, 47,
  ],
  mouth: [61, 62, 63, 64, 65, 66, 76, 77, 78, 79, 80, 81, 88, 89, 90],
  hair: [156, 160, 166, 178, 184, 190, 217, 226, 244, 250, 300, 304, 305, 344],
  eyewear: [0, 2, 3, 4, 5, 6, 7, 8, 9, 18, 19, 20, 21, 24, 25, 26],
  accessory: [0, 1, 2, 3, 5, 6, 10, 11, 16],
});

const presets = Object.freeze({
  signature: { description: 'Primary avatar', traits: {} },
  happy: {
    description: 'Happy, friendly, or welcoming',
    traits: { eyes: 3, brows: 20, mouth: 88 },
  },
  friendly: {
    description: 'Introductions and profile pages',
    traits: { eyes: 23, brows: 7, mouth: 89 },
  },
  focused: {
    description: 'Building, coding, or deep work',
    traits: { eyes: 30, brows: 11, mouth: 88 },
  },
  thinking: {
    description: 'Essays, analysis, or ideas',
    traits: { eyes: 55, brows: 36, mouth: 89 },
  },
  skeptical: {
    description: 'Reviews and critical takes',
    traits: { eyes: 35, brows: 44, mouth: 90 },
  },
  surprised: {
    description: 'Announcements and discoveries',
    traits: { eyes: 31, brows: 22, mouth: 64 },
  },
  sleepy: { description: 'Late-night work', traits: { eyes: 9, brows: 18, mouth: 89 } },
  confident: { description: 'Speaking and leadership', traits: { eyes: 34, brows: 30, mouth: 90 } },
  incognito: { description: 'Security and privacy', traits: { eyewear: 25, accessory: 0 } },
  night: { description: 'Dark-mode coding', traits: { eyewear: 24, accessory: 0 } },
  professional: {
    description: 'Clean professional profile',
    traits: { hair: 160, accessory: 0, eyes: 23, mouth: 89 },
  },
  casual: {
    description: 'Casual textured-hair profile',
    traits: { hair: 217, accessory: 0, eyes: 24 },
  },
  frontcap: {
    description: 'Neutral front cap',
    traits: { hair: 304, accessory: 0, eyes: 22, mouth: 90 },
  },
  bucket: { description: 'Neutral bucket hat', traits: { hair: 344, accessory: 0, eyes: 23 } },
  graduate: {
    description: 'Education and credentials',
    traits: { hair: 160, accessory: 5, eyes: 3, mouth: 89 },
  },
  celebration: {
    description: 'Launches and milestones',
    traits: { hair: 160, accessory: 10, eyes: 3, mouth: 88 },
  },
  busy: {
    description: 'Busy or under pressure',
    traits: { hair: 160, accessory: 11, eyes: 9, brows: 18 },
  },
  error: {
    description: '404 and error states',
    traits: { hair: 160, accessory: 1, eyes: 32, brows: 22, mouth: 90 },
  },
  confetti: {
    description: 'Celebratory cover or post',
    traits: { hair: 160, accessory: 2, eyes: 3, mouth: 88 },
  },
  calm: { description: 'Calm and approachable', traits: { eyes: 20, brows: 7, mouth: 89 } },
  curious: {
    description: 'Curious or exploring an idea',
    traits: { eyes: 24, brows: 23, mouth: 89 },
  },
  amused: { description: 'Amused and playful', traits: { eyes: 4, brows: 20, mouth: 88 } },
  wink: { description: 'Light playful reaction', traits: { eyes: 17, brows: 23, mouth: 89 } },
  determined: {
    description: 'Determined and decisive',
    traits: { eyes: 14, brows: 37, mouth: 90 },
  },
  concerned: {
    description: 'Concerned or cautious',
    traits: { eyes: 37, brows: 44, mouth: 89 },
  },
  noglasses: { description: 'Signature avatar without glasses', traits: { eyewear: 0 } },
  reader: {
    description: 'Reading and learning',
    traits: { eyewear: 7, eyes: 30, accessory: 0 },
  },
  wavy: {
    description: 'Neutral wavy-hair profile',
    traits: { hair: 166, accessory: 0, eyes: 23 },
  },
  messy: {
    description: 'Neutral messy-hair profile',
    traits: { hair: 244, accessory: 0, eyes: 26, mouth: 89 },
  },
  spiky: {
    description: 'Neutral spiky-hair profile',
    traits: { hair: 250, accessory: 0, eyes: 24 },
  },
  birthday: {
    description: 'Birthday post or greeting',
    traits: { hair: 160, accessory: 6, eyes: 3, mouth: 88 },
  },
  ai: {
    description: 'AI systems and models',
    traits: { overlay: 'ai', eyes: 30, brows: 11 },
  },
  agents: {
    description: 'AI agents and assistants',
    traits: { overlay: 'agents', eyes: 34, brows: 30 },
  },
  code: {
    description: 'Programming and code',
    traits: { overlay: 'code', eyes: 30, brows: 11 },
  },
  terminal: {
    description: 'CLI, tooling, and developer workflows',
    traits: { overlay: 'terminal', eyewear: 3, eyes: 30, accessory: 0 },
  },
  cpu: {
    description: 'Infrastructure and compute',
    traits: { overlay: 'cpu', eyes: 30, brows: 11 },
  },
  brain: {
    description: 'Machine learning and reasoning',
    traits: { overlay: 'brain', eyes: 55, brows: 36 },
  },
  cloud: {
    description: 'Cloud platforms and deployment',
    traits: { overlay: 'cloud', eyes: 23, brows: 7 },
  },
  data: {
    description: 'Data engineering and databases',
    traits: { overlay: 'database', eyes: 30, brows: 11 },
  },
  debug: {
    description: 'Debugging and incident posts',
    traits: { overlay: 'debug', eyes: 35, brows: 44 },
  },
  rocket: {
    description: 'Shipping and product launches',
    traits: { overlay: 'launch', eyes: 3, brows: 20 },
  },
  audio: {
    description: 'Podcasts, audio, and voice AI',
    traits: { overlay: 'audio', eyes: 23, brows: 7 },
  },
  idea: {
    description: 'Ideas, insights, and learning',
    traits: { overlay: 'idea', eyes: 55, brows: 36 },
  },
  click: {
    description: 'Product UX and interaction',
    traits: { overlay: 'cursor', eyes: 24, brows: 23 },
  },
  git: {
    description: 'Git, open source, and collaboration',
    traits: { overlay: 'git', eyes: 30, brows: 11 },
  },
  magic: {
    description: 'Generative AI and creative tooling',
    traits: { overlay: 'magic', eyes: 3, brows: 20 },
  },
});

const keywordPresets = [
  [/(ai agent|agents|assistant)/, 'agents'],
  [/(generative|genai|magic|creative ai)/, 'magic'],
  [/(machine learning|reasoning|brain)/, 'brain'],
  [/(artificial intelligence|\bai\b|model)/, 'ai'],
  [/(terminal|command line|\bcli\b|tooling)/, 'terminal'],
  [/(database|data engineer|\bdata\b)/, 'data'],
  [/(cloud|deploy|hosting|serverless)/, 'cloud'],
  [/(debug|bug|incident|fix)/, 'debug'],
  [/(rocket|ship|shipping|release)/, 'rocket'],
  [/(podcast|audio|voice)/, 'audio'],
  [/(git|open source|collaborat)/, 'git'],
  [/(cursor|click|interaction|\bux\b)/, 'click'],
  [/(cpu|compute|infrastructure|hardware)/, 'cpu'],
  [/(code|programming|software)/, 'code'],
  [/(404|error|broken|missing)/, 'error'],
  [/(graduate|graduation|degree|credential|education)/, 'graduate'],
  [/(birthday)/, 'birthday'],
  [/(confetti|milestone)/, 'confetti'],
  [/(celebrat|launch|party|win|success)/, 'celebration'],
  [/(busy|pressure|stressed|overload)/, 'busy'],
  [/(incognito|privacy|security|secret)/, 'incognito'],
  [/(night|dark|midnight)/, 'night'],
  [/(sleep|tired|late)/, 'sleepy'],
  [/(surpris|announce|discover|wow)/, 'surprised'],
  [/(skeptic|review|doubt|critical)/, 'skeptical'],
  [/(think|idea|analysis|essay|research)/, 'thinking'],
  [/(focus|build|code|work|developer)/, 'focused'],
  [/(confident|speak|talk|leader|presentation)/, 'confident'],
  [/(determined|decisive)/, 'determined'],
  [/(concern|cautious|worried)/, 'concerned'],
  [/(curious|explor)/, 'curious'],
  [/(amused|playful)/, 'amused'],
  [/(wink)/, 'wink'],
  [/(calm|relaxed)/, 'calm'],
  [/(read|learn|book)/, 'reader'],
  [/(no.?glasses)/, 'noglasses'],
  [/(happy|smil|friendly|welcome|hello)/, 'happy'],
  [/(professional|formal|profile)/, 'professional'],
  [/(bucket)/, 'bucket'],
  [/(front.?cap|baseball)/, 'frontcap'],
  [/(messy hair)/, 'messy'],
  [/(wavy hair)/, 'wavy'],
  [/(spiky hair)/, 'spiky'],
  [/(casual|textured)/, 'casual'],
];

function usage(exitCode = 0) {
  console.log(`Avatar harness

Usage:
  npm run avatar -- list
  npm run avatar -- generate happy --name happy-post
  npm run avatar -- generate "happy launch with a party hat"
  npm run avatar -- generate focused --eyes 30 --brows 11 --format both

Options:
  --name <slug>          Output name (defaults to preset + timestamp)
  --format <png|svg|both>  Default: both
  --size <pixels>        PNG output size; default 1200
  --background <hex|transparent>  Default: transparent
  --overlay <name[,name]>  Tech SVG overlay(s): ${avatarOverlayNames.join(', ')}
  --eyes/--brows/--mouth/--hair/--eyewear/--accessory <id>

Identity is locked: skin tone 1, nose 69, face canvas 1200x1200.
Only neutral, masculine-presenting, non-religious traits are accepted.`);
  process.exit(exitCode);
}

function parseArgs(argv) {
  const positional = [];
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) positional.push(arg);
    else {
      const key = arg.slice(2);
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`Missing value for --${key}`);
      options[key] = value;
      i += 1;
    }
  }
  return { positional, options };
}

function slugify(value) {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64) || 'avatar'
  );
}

function inferPreset(description) {
  const text = description.toLowerCase();
  if (presets[text]) return text;
  return keywordPresets.find(([pattern]) => pattern.test(text))?.[1] ?? 'signature';
}

function validateTrait(key, rawValue) {
  const value = Number(rawValue);
  if (!Number.isInteger(value) || !allowed[key]?.includes(value)) {
    throw new Error(
      `Trait ${key}=${rawValue} is not in the safe catalog. Allowed: ${allowed[key]?.join(', ')}`,
    );
  }
  return value;
}

async function getPart(category, id) {
  if (!id) return null;
  mkdirSync(partsRoot, { recursive: true });
  const target = join(partsRoot, `${category}-${id}.png`);
  if (!existsSync(target)) {
    const response = await fetch(`https://faces.notion.com/layers/${category}/${id}.png`);
    if (!response.ok)
      throw new Error(`Could not download ${category}/${id}: HTTP ${response.status}`);
    writeFileSync(target, Buffer.from(await response.arrayBuffer()));
  }
  return target;
}

function installVectorizer() {
  const probe = spawnSync('python3', ['-c', 'import vtracer'], {
    env: { ...process.env, PYTHONPATH: vectorizerRoot },
    stdio: 'ignore',
  });
  if (probe.status === 0) return;
  mkdirSync(vectorizerRoot, { recursive: true });
  console.log('Installing the local SVG vectorizer (one-time setup)...');
  const install = spawnSync(
    'python3',
    ['-m', 'pip', 'install', '--quiet', '--target', vectorizerRoot, 'vtracer==1.0.0'],
    { stdio: 'inherit' },
  );
  if (install.status !== 0)
    throw new Error('Could not install vtracer. PNG output is still available.');
}

async function generate(description, options) {
  const supportedOptions = new Set([
    'name',
    'format',
    'size',
    'background',
    'overlay',
    ...Object.keys(allowed),
  ]);
  for (const key of Object.keys(options)) {
    if (!supportedOptions.has(key))
      throw new Error(
        `Unknown or locked option --${key}. Run \`npm run avatar -- catalog\` for supported traits.`,
      );
  }
  const presetName = inferPreset(description);
  const preset = presets[presetName];
  const traits = { ...base, ...preset.traits };
  for (const key of Object.keys(allowed)) {
    if (options[key] !== undefined) traits[key] = validateTrait(key, options[key]);
  }
  traits.skintone = identity.skintone;
  traits.nose = identity.nose;
  const overlayNames = String(options.overlay ?? traits.overlay ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (overlayNames.length > 3) throw new Error('Use at most three tech overlays per avatar');
  for (const overlay of overlayNames) {
    if (!avatarOverlayNames.includes(overlay))
      throw new Error(`Unknown overlay ${overlay}. Allowed: ${avatarOverlayNames.join(', ')}`);
  }
  traits.overlay = overlayNames;

  const format = options.format ?? 'both';
  if (!['png', 'svg', 'both'].includes(format))
    throw new Error('--format must be png, svg, or both');
  const size = Number(options.size ?? 1200);
  if (!Number.isInteger(size) || size < 64 || size > 4096)
    throw new Error('--size must be between 64 and 4096');
  const background = options.background ?? 'transparent';
  if (background !== 'transparent' && !/^#[0-9a-f]{6}$/i.test(background))
    throw new Error('--background must be transparent or a six-digit hex color');

  const defaultName = `${presetName}-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const name = slugify(options.name ?? defaultName);
  const outputDir = join(generatedRoot, name);
  mkdirSync(outputDir, { recursive: true });
  const sourcePng = join(outputDir, `${name}-source.png`);
  const pngPath = join(outputDir, `${name}.png`);
  const svgPath = join(outputDir, `${name}.svg`);
  const recipePath = join(outputDir, `${name}.recipe.json`);
  const order = ['skintone', 'nose', 'hair', 'mouth', 'eyewear', 'eyes', 'accessory', 'brows'];
  const inputs = (await Promise.all(order.map((category) => getPart(category, traits[category]))))
    .filter(Boolean)
    .map((input) => ({ input, blend: 'over' }));
  for (const overlay of overlayNames) {
    inputs.push({ input: Buffer.from(createAvatarOverlaySvg(overlay)), blend: 'over' });
  }
  await sharp({
    create: { width: 1200, height: 1200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite(inputs)
    .png()
    .toFile(sourcePng);

  let raster = sharp(sourcePng).resize(size, size, { fit: 'contain' });
  if (background !== 'transparent') raster = raster.flatten({ background });
  await raster.png().toFile(pngPath);

  if (format === 'svg' || format === 'both') {
    installVectorizer();
    const vectorize = spawnSync('python3', [vectorizerScript, sourcePng, svgPath, name], {
      env: { ...process.env, PYTHONPATH: vectorizerRoot },
      stdio: 'inherit',
    });
    if (vectorize.status !== 0) throw new Error('SVG vectorization failed');
  }

  const recipe = {
    name,
    request: description,
    preset: presetName,
    presetDescription: preset.description,
    identity,
    traits,
    safety: {
      masculinePresenting: true,
      religiousOrCulturalSymbols: false,
      feminineCodedTraits: false,
    },
    outputs: {
      png: format === 'svg' ? null : pngPath,
      svg: format === 'png' ? null : svgPath,
    },
  };
  writeFileSync(recipePath, `${JSON.stringify(recipe, null, 2)}\n`);
  if (format === 'svg') {
    // The source PNG is needed only during tracing in SVG-only mode.
    await sharp(sourcePng).metadata();
  }
  console.log(
    `\nGenerated ${name}\nPreset: ${presetName} — ${preset.description}\nPNG: ${pngPath}\nSVG: ${format === 'png' ? 'not requested' : svgPath}\nRecipe: ${recipePath}`,
  );
}

const { positional, options } = parseArgs(process.argv.slice(2));
const command = positional.shift() ?? 'help';
try {
  if (['help', '-h', '--help'].includes(command)) usage(0);
  if (command === 'list') {
    console.log('Safe avatar presets:\n');
    for (const [name, value] of Object.entries(presets))
      console.log(`${name.padEnd(14)} ${value.description}`);
  } else if (command === 'catalog') {
    console.log(
      JSON.stringify({ identity, allowed, overlays: avatarOverlayNames, presets }, null, 2),
    );
  } else if (command === 'generate') {
    const description = positional.join(' ') || 'signature';
    await generate(description, options);
  } else {
    // Convenience: `npm run avatar -- happy --name foo`.
    await generate([command, ...positional].join(' '), options);
  }
} catch (error) {
  console.error(`Avatar generation failed: ${error.message}`);
  process.exit(1);
}
