export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/svg+xml',
];

/** Refuse what Content would refuse, before spending the upload. */
export function uploadProblem(file: File): string | null {
  if (!IMAGE_TYPES.includes(file.type))
    return `${file.name} is not an image Content accepts (PNG, JPEG, WebP, GIF, AVIF or SVG).`;
  if (file.size > MAX_UPLOAD_BYTES)
    return `${file.name} is ${(file.size / 1024 / 1024).toFixed(1)} MB. Images can be up to 5 MB.`;
  return null;
}
