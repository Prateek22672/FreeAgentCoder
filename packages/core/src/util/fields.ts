import type { Workspace } from '../workspace/types';
import { codeFiles } from './wiring';

/**
 * A record's field saved under one name and read under another: a tester's jewellery desk (22 Nov) saved each sale's
 * paymentMode, while the invoice PDF and the customer's invoice page read paymentMethod, so every invoice said "Cash"
 * whatever was paid. In JavaScript nothing catches it, and the build passes. Found by name: a field read somewhere and
 * never set anywhere, beside one that is set whose name differs only in a word that means the same (mode and method,
 * qty and quantity, total and amount).
 */

/** Words that name the same thing in a field's last word. */
const SAME: string[][] = [
  ['mode', 'method', 'type', 'kind'],
  ['qty', 'quantity', 'count'],
  ['amount', 'total', 'sum'],
  ['name', 'title', 'label'],
  ['phone', 'mobile', 'tel'],
  ['date', 'time', 'timestamp', 'at'],
  ['email', 'mail'],
  ['note', 'notes', 'remark', 'remarks', 'comment'],
  ['items', 'lines', 'products'],
  ['price', 'rate', 'cost'],
  ['address', 'addr'],
  ['received', 'paid'],
];
const groupOf = (word: string) => SAME.findIndex((g) => g.includes(word));

/** A camelCase name as its head and last word: paymentMode → ["payment", "mode"]. */
function split(name: string): [string, string] | undefined {
  const words = name.split(/(?=[A-Z])/).map((w) => w.toLowerCase());
  return words.length >= 2 ? [words.slice(0, -1).join(''), words[words.length - 1]!] : undefined;
}

const CODE = /\.(?:[cm]?[jt]sx?)$/i;
const lineAt = (src: string, at: number) => src.slice(0, at).split('\n').length;

export interface FieldIssue {
  file: string;
  line: number;
  message: string;
}

/** Every field read under a name that is never set, beside one that is: in the project, or in the files given. */
export async function fieldIssues(ws: Workspace, dir = ws.root, files?: string[]): Promise<FieldIssue[]> {
  const set = new Map<string, { file: string; line: number }>();
  const reads = new Map<string, { file: string; line: number }[]>();
  for (const file of files?.filter((f) => CODE.test(f)) ?? (await codeFiles(ws, dir))) {
    const src = await ws.readFile(file).catch(() => '');
    const rel = ws.relative(file);
    // Set: a key in an object or a type ({ paymentMode: …, }), or shorthand on a line of its own ({ total, paymentMode, }).
    for (const m of src.matchAll(/(?:^|[{,(\s])([a-z][A-Za-z0-9]*)\??\s*:(?!:)/gm)) if (!set.has(m[1]!)) set.set(m[1]!, { file: rel, line: lineAt(src, m.index) });
    for (const m of src.matchAll(/^[ \t]*([a-z][A-Za-z0-9]*)[ \t]*,?[ \t]*$/gm)) if (!set.has(m[1]!)) set.set(m[1]!, { file: rel, line: lineAt(src, m.index) });
    // Also a field assigned on an object (order.paymentMode = …).
    for (const m of src.matchAll(/\.([a-z][A-Za-z0-9]*)\s*=(?!=)/g)) if (!set.has(m[1]!)) set.set(m[1]!, { file: rel, line: lineAt(src, m.index) });
    // Read: a field of something (invoice.paymentMethod, order?.paymentMethod).
    for (const m of src.matchAll(/\??\.([a-z][A-Za-z0-9]*[A-Z][A-Za-z0-9]*)\b(?!\s*\()/g)) {
      const list = reads.get(m[1]!) ?? [];
      if (list.length < 4 && !list.some((r) => r.file === rel)) list.push({ file: rel, line: lineAt(src, m.index) });
      reads.set(m[1]!, list);
    }
  }
  // Two names for one field, each read somewhere: the screens that read the other never see what this one saved (seed
  // data may set both, as the tester's did, so "never set" alone missed it).
  const issues: FieldIssue[] = [];
  const said = new Set<string>();
  for (const [read, where] of reads) {
    const parts = split(read);
    if (!parts) continue;
    const group = groupOf(parts[1]);
    if (group < 0) continue;
    for (const [other, otherWhere] of reads) {
      const twin = split(other);
      if (other === read || !twin || twin[0] !== parts[0] || twin[1] === parts[1] || groupOf(twin[1]) !== group) continue;
      const key = [read, other].sort().join('|');
      if (said.has(key)) continue;
      said.add(key);
      const at = (list: { file: string; line: number }[]) => list.map((w) => `${w.file} (line ${w.line})`).join(', ');
      const saved = (name: string) => (set.has(name) ? `, set in ${set.get(name)!.file} (line ${set.get(name)!.line})` : ', never set');
      issues.push({
        file: where[0]!.file,
        line: where[0]!.line,
        message: `One field under two names: ${read} is read in ${at(where)}${saved(read)}; ${other} is read in ${at(otherWhere)}${saved(other)}. What one place saves never shows in the others. Use one name everywhere.`,
      });
    }
  }
  return issues;
}
