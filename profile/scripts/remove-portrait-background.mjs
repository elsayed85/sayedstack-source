#!/usr/bin/env node

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const input = join(root, 'public', 'images', 'elsayed-avatar.jpg');
const output = join(root, 'public', 'images', 'elsayed-avatar-cutout.png');

const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const rgba = Buffer.alloc(info.width * info.height * 4);

// The source uses a flat burgundy backdrop. Estimate it from the top edge so
// this remains reproducible if the JPEG is recompressed later.
const samples = [];
for (let x = 0; x < info.width; x += 4) {
  const index = x * info.channels;
  samples.push([data[index], data[index + 1], data[index + 2]]);
}
const median = (channel) =>
  samples.map((sample) => sample[channel]).sort((a, b) => a - b)[Math.floor(samples.length / 2)];
const background = [median(0), median(1), median(2)];

const transparentAt = 8;
const opaqueAt = 65;
for (let pixel = 0; pixel < info.width * info.height; pixel += 1) {
  const source = pixel * info.channels;
  const target = pixel * 4;
  const red = data[source];
  const green = data[source + 1];
  const blue = data[source + 2];
  const distance = Math.sqrt(
    (red - background[0]) ** 2 +
      (green - background[1]) ** 2 * 1.25 +
      (blue - background[2]) ** 2 * 1.15,
  );
  const normalized = Math.max(
    0,
    Math.min(1, (distance - transparentAt) / (opaqueAt - transparentAt)),
  );
  const alpha = normalized * normalized * (3 - 2 * normalized);

  rgba[target] = red;
  rgba[target + 1] = green;
  rgba[target + 2] = blue;
  rgba[target + 3] = Math.round(alpha * 255);
}

await sharp(rgba, {
  raw: { width: info.width, height: info.height, channels: 4 },
})
  .png({ compressionLevel: 9, adaptiveFiltering: true })
  .toFile(output);

console.log(`Removed ${background.join(',')} background → ${output}`);
