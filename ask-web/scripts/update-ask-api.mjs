import { mkdir, readFile, writeFile } from 'node:fs/promises';
import openapiTS, { astToString } from 'openapi-typescript';
const source = await readFile(new URL('../../ask/openapi.json', import.meta.url), 'utf8');
const target = new URL('../src/lib/ask/', import.meta.url);
await mkdir(target, { recursive: true });
await writeFile(new URL('openapi.json', target), source);
await writeFile(new URL('schema.d.ts', target), astToString(await openapiTS(JSON.parse(source))));
