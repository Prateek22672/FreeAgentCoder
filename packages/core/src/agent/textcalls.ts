import { cleanToolName } from '../providers/openai';
import type { ToolCall } from '../types';
import { toolCallId } from '../util/ids';
import { parseToolArgs } from '../util/json';

/**
 * Some models (small local ones especially) "call" tools by writing the call
 * into their reply instead of using the API's tool-calling channel:
 *   <tool_call>{"name": "read_file", "arguments": {"path": "a.ts"}}</tool_call>
 *   <function=read_file>{"path": "a.ts"}</function>
 *   ```json {"name": "read_file", "arguments": {...}} ```
 * We recover those so the agent still works, but only for known tool names.
 */
export function extractTextToolCalls(
  text: string,
  toolNames: Set<string>,
  params?: Map<string, Record<string, string>>,
): { text: string; calls: ToolCall[] } | null {
  if (!text || !/[<{]/.test(text)) return null;
  const calls: ToolCall[] = [];
  let rest = text;

  // Cline's XML format, which many open models were tuned on: <read_file><path>a.ts</path></read_file>.
  const xml = params ? xmlCall(rest, params) : null;
  if (xml) {
    calls.push(xml.call);
    rest = rest.slice(0, xml.start) + rest.slice(xml.end);
  }

  rest = rest.replace(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g, (whole, body: string) => {
    const call = fromJson(body, toolNames);
    if (!call) return whole;
    calls.push(call);
    return '';
  });

  rest = rest.replace(/<function=([\w.-]+)>\s*([\s\S]*?)\s*<\/function>/g, (whole, name: string, body: string) => {
    const clean = cleanToolName(name);
    const args = parseToolArgs(body);
    if (!toolNames.has(clean) || !args.ok) return whole;
    calls.push({ id: toolCallId(), name: clean, args: args.value });
    return '';
  });

  if (!calls.length) {
    const trimmed = rest.trim();
    const fenced = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/.exec(trimmed);
    const candidate = fenced ? fenced[1]!.trim() : trimmed;
    if (candidate.startsWith('{') && candidate.endsWith('}')) {
      const call = fromJson(candidate, toolNames);
      if (call) {
        calls.push(call);
        rest = '';
      }
    }
  }
  return calls.length ? { text: rest.trim(), calls } : null;
}

function fromJson(body: string, toolNames: Set<string>): ToolCall | null {
  const parsed = parseToolArgs(body);
  if (!parsed.ok) return null;
  const obj = parsed.value;
  const fn = obj.function as Record<string, unknown> | undefined;
  const rawName = obj.name ?? obj.tool ?? obj.tool_name ?? fn?.name;
  if (typeof rawName !== 'string') return null;
  const name = cleanToolName(rawName);
  if (!toolNames.has(name)) return null;
  let args = obj.arguments ?? obj.parameters ?? obj.args ?? obj.input ?? fn?.arguments ?? {};
  if (typeof args === 'string') {
    const inner = parseToolArgs(args);
    if (!inner.ok) return null;
    args = inner.value;
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return null;
  return { id: toolCallId(), name, args: args as Record<string, unknown> };
}

/** Parameters whose values are file text, which may hold their own closing tag: read up to the last one (Cline). */
const BULKY = new Set(['content', 'new_string', 'old_string', 'code', 'diff']);

/**
 * One call written as XML, the format Cline used for models without tool calling (idea from cline/cline v3.89.2
 * `parse-assistant-message.ts`, Apache-2.0; our own code): the outer tag must be a known tool and the inner tags its
 * parameters. An unclosed call is not run. Only the first, as Cline ran one a message.
 */
function xmlCall(text: string, params: Map<string, Record<string, string>>): { call: ToolCall; start: number; end: number } | null {
  for (const m of text.matchAll(/<([a-z][a-z0-9_]*)>/g)) {
    const name = m[1]!;
    const props = params.get(name);
    if (!props) continue;
    const close = `</${name}>`;
    const end = text.lastIndexOf(close);
    if (end < m.index!) return null;
    const inner = text.slice(m.index! + m[0].length, end);
    const args: Record<string, unknown> = {};
    for (const [param, type] of Object.entries(props)) {
      const open = `<${param}>`;
      const at = inner.indexOf(open);
      if (at < 0) continue;
      const closeParam = `</${param}>`;
      const stop = BULKY.has(param) ? inner.lastIndexOf(closeParam) : inner.indexOf(closeParam, at);
      if (stop < at) continue;
      const raw = inner.slice(at + open.length, stop).replace(/^\r?\n/, '').replace(/\r?\n$/, '');
      args[param] = typed(raw, type);
    }
    return { call: { id: toolCallId(), name, args }, start: m.index!, end: end + close.length };
  }
  return null;
}

function typed(raw: string, type: string): unknown {
  if (type === 'integer' || type === 'number') {
    const n = Number(raw.trim());
    return Number.isFinite(n) ? n : raw;
  }
  if (type === 'boolean') return /^\s*true\s*$/i.test(raw) ? true : /^\s*false\s*$/i.test(raw) ? false : raw;
  if (type === 'array' || type === 'object') {
    const parsed = parseToolArgs(raw.trim().startsWith('{') ? raw : `{"v":${raw}}`);
    if (parsed.ok) return raw.trim().startsWith('{') ? parsed.value : parsed.value.v;
  }
  return raw;
}
