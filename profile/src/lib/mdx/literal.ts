/**
 * Reads the value of an MDX `{...}` expression when, and only when, it is plain data (ADR 0011):
 * strings, template strings and `String.raw` templates without `${}`, numbers, true/false/null, arrays and
 * objects of those, and comments. Anything else throws `NotLiteralError`. The grammar matches Content's
 * `mdx_literals.py`; this is the authoritative check because the site renders what it accepts.
 *
 * The value is built by this parser. Nothing is ever evaluated.
 */

export type LiteralValue =
  string | number | boolean | null | LiteralValue[] | { [key: string]: LiteralValue };

export class NotLiteralError extends Error {
  name = 'NotLiteralError';
}

const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const IDENTIFIER = /[A-Za-z_$][\w$]*/y;
const RAW_TAG = 'String.raw`';
const SIMPLE_ESCAPES: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '\r',
  b: '\b',
  f: '\f',
  v: '\v',
  '0': '\0',
};
const MAX_DEPTH = 64;

class Parser {
  pos = 0;
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }

  fail(message: string): never {
    throw new NotLiteralError(`${message} (at character ${this.pos + 1})`);
  }

  peek(): string {
    return this.text[this.pos] ?? '';
  }

  skip(): void {
    const { text } = this;
    while (this.pos < text.length) {
      if (/\s/.test(text[this.pos]!)) {
        this.pos++;
      } else if (text.startsWith('/*', this.pos)) {
        const end = text.indexOf('*/', this.pos + 2);
        if (end < 0) this.fail('unclosed comment');
        this.pos = end + 2;
      } else if (text.startsWith('//', this.pos)) {
        const end = text.indexOf('\n', this.pos);
        this.pos = end < 0 ? text.length : end;
      } else {
        return;
      }
    }
  }

  match(pattern: RegExp): string | undefined {
    pattern.lastIndex = this.pos;
    const found = pattern.exec(this.text);
    if (!found) return undefined;
    this.pos += found[0].length;
    return found[0];
  }

  value(depth: number): LiteralValue {
    if (depth > MAX_DEPTH) this.fail('data is nested too deeply');
    const char = this.peek();
    if (char === '"' || char === "'") return this.string(char);
    if (char === '`') return this.template(false);
    if (this.text.startsWith(RAW_TAG, this.pos)) {
      this.pos += RAW_TAG.length - 1;
      return this.template(true);
    }
    if (char === '[') return this.array(depth);
    if (char === '{') return this.object(depth);
    const number = this.match(NUMBER);
    if (number !== undefined) return Number(number);
    const start = this.pos;
    const word = this.match(IDENTIFIER);
    if (word === 'true') return true;
    if (word === 'false') return false;
    if (word === 'null') return null;
    this.pos = start;
    this.fail('only strings, numbers, true/false/null, arrays and objects are allowed');
  }

  string(quote: string): string {
    this.pos++;
    let out = '';
    for (;;) {
      const char = this.peek();
      if (char === quote) break;
      if (char === '' || char === '\n' || char === '\r') this.fail('unclosed string');
      if (char === '\\') out += this.escape();
      else {
        out += char;
        this.pos++;
      }
    }
    this.pos++;
    return out;
  }

  template(raw: boolean): string {
    this.pos++;
    let out = '';
    for (;;) {
      const char = this.peek();
      if (char === '`') break;
      if (char === '') this.fail('unclosed template string');
      if (this.text.startsWith('${', this.pos)) this.fail('${...} runs code');
      if (char === '\\') {
        if (raw) {
          out += this.text.slice(this.pos, this.pos + 2);
          this.pos += 2;
        } else {
          out += this.escape();
        }
      } else {
        out += char;
        this.pos++;
      }
    }
    this.pos++;
    return out;
  }

  /** At a backslash: returns the character(s) it stands for and moves past the escape. */
  escape(): string {
    const { text } = this;
    const next = text[this.pos + 1] ?? '';
    if (next === '') this.fail('unfinished escape');
    let found: RegExpMatchArray | null;
    if ((found = text.slice(this.pos + 1).match(/^u\{([0-9a-fA-F]{1,6})\}/))) {
      const code = Number.parseInt(found[1]!, 16);
      if (code > 0x10ffff) this.fail('invalid escape');
      this.pos += 1 + found[0].length;
      return String.fromCodePoint(code);
    }
    if ((found = text.slice(this.pos + 1).match(/^(?:u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2}))/))) {
      this.pos += 1 + found[0].length;
      return String.fromCharCode(Number.parseInt((found[1] ?? found[2])!, 16));
    }
    if (next === 'u' || next === 'x') this.fail('invalid escape');
    this.pos += 2;
    if (next === '\r') {
      if (text[this.pos] === '\n') this.pos++;
      return '';
    }
    if (next === '\n' || next === ' ' || next === ' ') return '';
    return SIMPLE_ESCAPES[next] ?? next;
  }

  array(depth: number): LiteralValue[] {
    const items: LiteralValue[] = [];
    this.sequence(']', () => items.push(this.value(depth + 1)));
    return items;
  }

  object(depth: number): { [key: string]: LiteralValue } {
    const record = Object.create(null) as { [key: string]: LiteralValue };
    this.sequence('}', () => {
      const char = this.peek();
      const key =
        char === '"' || char === "'"
          ? this.string(char)
          : (this.match(IDENTIFIER) ?? this.fail('object keys must be names or strings'));
      if (key === '__proto__') this.fail('__proto__ is not allowed as a key');
      this.skip();
      if (this.peek() !== ':') this.fail("expected ':'");
      this.pos++;
      this.skip();
      record[key] = this.value(depth + 1);
    });
    return record;
  }

  /** `[a, b,]` or `{k: v,}` after the opening bracket: items separated by commas. */
  sequence(close: string, item: () => void): void {
    this.pos++;
    this.skip();
    while (this.peek() !== close) {
      if (this.peek() === '') this.fail(`expected ${close}`);
      item();
      this.skip();
      if (this.peek() === ',') {
        this.pos++;
        this.skip();
      } else if (this.peek() !== close) {
        this.fail(`expected ',' or ${close}`);
      }
    }
    this.pos++;
  }
}

/**
 * The value of an expression's source (the text between `{` and `}`), or `undefined` for an empty or
 * comment-only expression.
 */
export function parseLiteral(source: string): LiteralValue | undefined {
  const parser = new Parser(source);
  parser.skip();
  if (parser.pos >= source.length) return undefined;
  const value = parser.value(0);
  parser.skip();
  if (parser.pos < source.length) parser.fail('unexpected text after the value');
  return value;
}

/** Every string inside a value, for URL checks. */
export function literalStrings(value: LiteralValue | undefined): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(literalStrings);
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([key, item]) => [key, ...literalStrings(item)]);
  return [];
}
