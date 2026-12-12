import { mkdir, readFile, writeFile } from 'node:fs/promises';
import openapiTS, { astToString } from 'openapi-typescript';

const source = new URL('../../ask/openapi.json', import.meta.url);
const target = new URL('../src/modules/ask/api/schema.d.ts', import.meta.url);
await mkdir(new URL('.', target), { recursive: true });
await writeFile(target, astToString(await openapiTS(JSON.parse(await readFile(source, 'utf8')))));
