import type { JsonSchema } from '../types';

/**
 * Lenient argument validation. Weaker models routinely send numbers as
 * strings, `null` for optional fields, or Claude-style names like `file_path`
 * for our `path` — rejecting those wastes a round trip, so we coerce what is
 * unambiguous and only error on what is genuinely wrong.
 */

const ALIASES: Record<string, string[]> = {
  path: ['file_path', 'filepath', 'file', 'filename', 'file_name', 'directory', 'dir'],
  content: ['contents', 'text', 'file_content', 'file_text', 'new_content', 'data'],
  old_string: ['old_str', 'oldString', 'old_text', 'oldText', 'search', 'find', 'old'],
  new_string: ['new_str', 'newString', 'new_text', 'newText', 'replace', 'replacement', 'new'],
  command: ['cmd', 'shell_command', 'script'],
  pattern: ['regex', 'query', 'glob_pattern'],
};

export interface Validated {
  value: Record<string, unknown>;
  errors: string[];
}

export function validateArgs(schema: JsonSchema, input: Record<string, unknown>): Validated {
  const props = schema.properties ?? {};
  const args = { ...input };

  for (const [target, aliases] of Object.entries(ALIASES)) {
    if (!(target in props) || args[target] !== undefined) continue;
    const alias = aliases.find((a) => args[a] !== undefined && !(a in props));
    if (alias) {
      args[target] = args[alias];
      delete args[alias];
    }
  }

  const value: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const [key, raw] of Object.entries(args)) {
    const prop = props[key];
    if (!prop) continue; // unknown keys are ignored
    const result = coerce(withoutCallMarkup(key, raw), prop, key);
    if (result.error) errors.push(result.error);
    else if (result.value !== undefined) value[key] = result.value;
  }
  for (const key of schema.required ?? []) {
    if (value[key] === undefined && !errors.some((e) => e.includes(`"${key}"`))) {
      errors.push(`missing required parameter "${key}"`);
    }
  }
  return { value, errors };
}

/**
 * A model's own call markup left inside a value: read_file got '<parameter name="path">client/src/components/AuthProvider.tsx'
 * in a real run and failed with "File not found". Only the tag naming this very key is taken off.
 */
export function withoutCallMarkup(key: string, raw: unknown): unknown {
  if (typeof raw !== 'string' || !raw.includes('<parameter') || !/^\w+$/.test(key)) return raw;
  const open = new RegExp(`^\\s*<parameter\\s+name=["']?${key}["']?\\s*>\\s*`);
  return open.test(raw) ? raw.replace(open, '').replace(/\s*<\/parameter>\s*$/, '') : raw;
}

function types(schema: JsonSchema): string[] {
  if (!schema.type) return [];
  return Array.isArray(schema.type) ? schema.type : [schema.type];
}

function coerce(raw: unknown, schema: JsonSchema, key: string): { value?: unknown; error?: string } {
  if (raw === null || raw === undefined) return {};
  const allowed = types(schema);
  let value: unknown = raw;

  if (allowed.length && !allowed.some((t) => matches(value, t))) {
    const converted = convert(value, allowed);
    if (converted === undefined) {
      // Text where a list or an object belongs: say what is wrong with it, or the same text is sent again and again.
      const structured = allowed.find((t) => t === 'array' || t === 'object');
      if (structured && typeof raw === 'string' && /^\s*(?:```\w*\s*)?[[{]/.test(raw)) {
        const why = parseLoose(raw).error ?? 'it is not the right kind of value';
        return { error: `"${key}" should be ${structured === 'array' ? 'an array' : 'an object'} itself, not text; the text sent cannot be read as JSON: ${why}. Send ${key} as ${structured === 'array' ? 'an array' : 'an object'} (no quotes around it)` };
      }
      return { error: `"${key}" should be ${allowed.join(' or ')}, got ${describe(raw)}` };
    }
    value = converted;
  }

  if (schema.enum && !schema.enum.includes(value)) {
    return { error: `"${key}" must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}` };
  }

  if (Array.isArray(value) && schema.items) {
    const items: unknown[] = [];
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      if (schema.items.properties && item && typeof item === 'object' && !Array.isArray(item)) {
        const inner = validateArgs(schema.items, item as Record<string, unknown>);
        if (inner.errors.length) return { error: `"${key}[${i}]": ${inner.errors.join('; ')}` };
        items.push(inner.value);
      } else {
        const inner = coerce(item, schema.items, `${key}[${i}]`);
        if (inner.error) return inner;
        items.push(inner.value);
      }
    }
    value = items;
  }
  return { value };
}

function matches(value: unknown, type: string): boolean {
  switch (type) {
    case 'string':
      return typeof value === 'string';
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'array':
      return Array.isArray(value);
    case 'object':
      return !!value && typeof value === 'object' && !Array.isArray(value);
    default:
      return true;
  }
}

function convert(value: unknown, allowed: string[]): unknown {
  for (const type of allowed) {
    switch (type) {
      case 'string':
        if (typeof value === 'number' || typeof value === 'boolean') return String(value);
        if (Array.isArray(value) && value.every((v) => typeof v === 'string')) return value.join('\n');
        break;
      case 'integer':
      case 'number': {
        const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
        if (Number.isFinite(n)) return type === 'integer' ? Math.trunc(n) : n;
        if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
        break;
      }
      case 'boolean':
        if (value === 'true' || value === 1 || value === '1') return true;
        if (value === 'false' || value === 0 || value === '0') return false;
        break;
      case 'array':
      case 'object':
        if (typeof value === 'string') {
          const parsed = parseLoose(value).value;
          if (matches(parsed, type)) return parsed;
        }
        break;
    }
  }
  return undefined;
}

/**
 * JSON as models actually write it inside a string argument: trailing commas, 'single quotes', Python's True, False
 * and None, raw line breaks inside strings, \' escapes, a ```json fence. A real deck's slides came as such a string
 * eight times in a row; each was refused as "should be array" and the task spent 2M tokens trying to get round it.
 */
export function parseLoose(text: string): { value?: unknown; error?: string } {
  const body = text.trim().replace(/^```(?:json|javascript|js|python)?\s*\n?/i, '').replace(/\n?```\s*$/, '');
  try {
    return { value: JSON.parse(body) };
  } catch (first) {
    let out = '';
    let quote = '';
    for (let i = 0; i < body.length; i++) {
      const c = body[i]!;
      if (quote) {
        if (c === '\\') {
          const next = body[i + 1] ?? '';
          // \' is not a JSON escape; inside a "string" it is just the quote.
          out += next === "'" ? "'" : c + next;
          i++;
        } else if (c === quote) {
          out += '"';
          quote = '';
        } else if (c === '"') {
          out += '\\"';
        } else if (c === '\n') {
          out += '\\n';
        } else if (c === '\r') {
          out += '\\r';
        } else if (c === '\t') {
          out += '\\t';
        } else {
          out += c;
        }
        continue;
      }
      if (c === '"' || c === "'") {
        quote = c;
        out += '"';
      } else if (c === ',' && /^\s*[\]}]/.test(body.slice(i + 1))) {
        // a trailing comma
      } else if (/[A-Za-z]/.test(c) && !/[A-Za-z0-9_]/.test(body[i - 1] ?? '')) {
        const word = /^[A-Za-z_]\w*/.exec(body.slice(i))![0];
        out += word === 'True' ? 'true' : word === 'False' ? 'false' : word === 'None' ? 'null' : word;
        i += word.length - 1;
      } else {
        out += c;
      }
    }
    try {
      return { value: JSON.parse(out) };
    } catch {
      const message = (first as Error).message;
      const at = /position (\d+)/.exec(message);
      const near = at ? ` near "${body.slice(Math.max(0, Number(at[1]) - 30), Number(at[1]) + 30).replace(/\s+/g, ' ')}"` : '';
      const opened = (body.match(/[[{]/g) ?? []).length - (body.match(/[\]}]/g) ?? []).length;
      return { error: opened > 0 ? `it is cut off before its end (${opened} bracket${opened === 1 ? '' : 's'} never closed)` : `${message}${near}` };
    }
  }
}

function describe(value: unknown): string {
  if (Array.isArray(value)) return 'an array';
  if (value === null) return 'null';
  return typeof value === 'object' ? 'an object' : `${typeof value} ${JSON.stringify(value).slice(0, 40)}`;
}
