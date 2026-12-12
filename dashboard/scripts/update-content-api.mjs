// Copies Content's OpenAPI document and regenerates the typed client (ADR 0016: one client per service).
// Source: ../content/openapi.json (the contract in Content's repo), or CONTENT_OPENAPI_URL.
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';

const target = new URL('../openapi/content.json', import.meta.url);
const url = process.env.CONTENT_OPENAPI_URL;
const text = url
  ? await (await fetch(url)).text()
  : await readFile(new URL('../../content/openapi.json', import.meta.url), 'utf8');
JSON.parse(text);
await writeFile(target, text);
execFileSync(
  'npx',
  ['openapi-typescript', 'openapi/content.json', '-o', 'src/modules/content/api/schema.d.ts'],
  { stdio: 'inherit', cwd: new URL('..', import.meta.url) },
);
