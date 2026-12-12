import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FIXTURE_PREVIEW_ID, handle } from './fixtures/content-api/api.ts';

// The fixture API must answer in Content's documented shapes, or the site is tested against fiction.
type Schema = {
  $ref?: string;
  type?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  anyOf?: Schema[];
  enum?: unknown[];
};
const spec = JSON.parse(
  readFileSync(new URL('../src/lib/content/openapi.json', import.meta.url), 'utf8'),
) as { paths: Record<string, Record<string, { responses: Record<string, any> }>> };

function resolve(schema: Schema): Schema {
  if (!schema.$ref) return schema;
  const name = schema.$ref.split('/').at(-1)!;
  return resolve((spec as any).components.schemas[name]);
}

function errors(value: unknown, input: Schema, at = '$'): string[] {
  const schema = resolve(input);
  if (schema.anyOf) {
    return schema.anyOf.some((option) => errors(value, option, at).length === 0)
      ? []
      : [`${at}: matches no allowed shape`];
  }
  if (schema.enum && !schema.enum.includes(value)) return [`${at}: ${String(value)} not in enum`];
  switch (schema.type) {
    case 'null':
      return value === null ? [] : [`${at}: expected null`];
    case 'string':
      return typeof value === 'string' ? [] : [`${at}: expected string`];
    case 'integer':
      return Number.isInteger(value) ? [] : [`${at}: expected integer`];
    case 'boolean':
      return typeof value === 'boolean' ? [] : [`${at}: expected boolean`];
    case 'array':
      return Array.isArray(value)
        ? value.flatMap((item, index) => errors(item, schema.items ?? {}, `${at}[${index}]`))
        : [`${at}: expected array`];
    case 'object': {
      if (!value || typeof value !== 'object') return [`${at}: expected object`];
      const record = value as Record<string, unknown>;
      return [
        ...(schema.required ?? [])
          .filter((key) => !(key in record))
          .map((key) => `${at}.${key}: missing`),
        ...Object.entries(schema.properties ?? {}).flatMap(([key, property]) =>
          key in record ? errors(record[key], property, `${at}.${key}`) : [],
        ),
        ...Object.keys(record)
          .filter((key) => !(key in (schema.properties ?? {})))
          .map((key) => `${at}.${key}: not in the API`),
      ];
    }
    default:
      return [];
  }
}

function check(path: string, url: string): void {
  const { status, body } = handle('GET', new URL(url, 'http://fixture'));
  assert.equal(status, 200, url);
  const schema = spec.paths[path]!.get!.responses['200'].content['application/json'].schema;
  assert.deepEqual(errors(body, schema), [], url);
}

test('fixture responses match the Content OpenAPI document', () => {
  check(
    '/content/v1/posts/by-id/{post_id}',
    '/content/v1/posts/by-id/0193a000-0000-7000-8000-000000000001',
  );
  check('/content/v1/posts', '/content/v1/posts?lang=en&limit=100');
  check('/content/v1/posts', '/content/v1/posts?fields=full&kind=talk');
  for (const [lang, slug] of [
    ['en', 'agent-boundaries'],
    ['en', 'evaluating-agents'],
    ['en', 'fixture-link'],
    ['de', 'agenten-grenzen'],
  ]) {
    check('/content/v1/posts/{lang}/{slug}', `/content/v1/posts/${lang}/${slug}`);
  }
  check('/content/v1/topics', '/content/v1/topics?lang=ar');
  check('/content/v1/series', '/content/v1/series');
  check('/content/v1/series/{lang}/{slug}', '/content/v1/series/en/agents-in-production');
  check('/content/v1/previews/{preview_id}', `/content/v1/previews/${FIXTURE_PREVIEW_ID}`);
});

test('the generated API types match the checked-in OpenAPI document', async () => {
  const { default: openapiTS, astToString } = await import('openapi-typescript');
  const generated = astToString(
    await openapiTS(new URL('../src/lib/content/openapi.json', import.meta.url)),
  );
  const checkedIn = readFileSync(
    new URL('../src/lib/content/api-types.ts', import.meta.url),
    'utf8',
  );
  assert.equal(
    checkedIn.replace(/^\/\*\*[\s\S]*?\*\/\n\n/, ''),
    generated,
    'Run `npm run api:types` after updating openapi.json.',
  );
});
