import { createHash } from 'node:crypto';
import { parse, type ParserPlugin } from '@babel/parser';

/**
 * A change that would leave a JS/TS file unparsable is refused before it is saved, with the line and the parser's own
 * words, so a model fixes the syntax at once instead of meeting it later as a build error several steps away.
 *
 * The parser is Babel's (MIT, bundled): a project's own TypeScript cannot be borrowed, as TypeScript 7 no longer has a
 * JavaScript API to parse with. Only syntax is checked, never types. A file that does not parse now can still be fixed
 * step by step (only a change that breaks a clean file, or a new file that does not parse, is refused), and the same
 * content sent again after a refusal is let through, so a disagreement between parsers can never block valid code.
 */

const SOURCE = /\.([cm]?)([jt])s(x?)$/i;
const DECLARATION = /\.d\.[cm]?ts$/i;
/** Recovered errors that are about names and scopes, not syntax: the compiler judges these. */
const SCOPE_ONLY = new Set(['VarRedeclaration', 'ModuleExportUndefined', 'DuplicateExport', 'ExportBindingIsString']);
/** Content refused once, per file: sent again unchanged, it is saved. */
const refused = new Map<string, Set<string>>();

function pluginsFor(file: string, decorators: ParserPlugin): ParserPlugin[] | undefined {
  const m = SOURCE.exec(file);
  if (!m || DECLARATION.test(file)) return undefined;
  const ts = m[2]!.toLowerCase() === 't';
  // JSX is allowed in .js files (older React projects), never in .ts.
  const jsx = m[3] || !ts;
  return [...(ts ? (['typescript'] as ParserPlugin[]) : []), ...(jsx ? (['jsx'] as ParserPlugin[]) : []), decorators, 'explicitResourceManagement', 'importAttributes'];
}

/** The first syntax error in a source text, as "line N: message"; undefined when it parses (or is not JS/TS). */
export function syntaxError(file: string, text: string): string | undefined {
  const found = firstSyntaxError(file, text);
  return found && `line ${found.line ?? '?'}: ${found.message}`;
}

/**
 * The text around a syntax error, as the model sent it, so it sees what is wrong (15 Nov: "line 1: Unexpected token,
 * expected ','" came back again and again with nothing to show what line 1 said).
 */
export function syntaxExcerpt(text: string, line?: number, column?: number): string | undefined {
  if (!line) return undefined;
  const raw = text.split('\n')[line - 1];
  if (raw === undefined) return undefined;
  const at = Math.max(0, Math.min(raw.length, column ?? 0));
  const from = Math.max(0, at - 70);
  const shown = `${from > 0 ? '…' : ''}${raw.slice(from, at)}⟨here⟩${raw.slice(at, at + 50)}${at + 50 < raw.length ? '…' : ''}`;
  return shown.replace(/\t/g, ' ').replace(/\r/g, '');
}

function firstSyntaxError(file: string, text: string): { line?: number; column?: number; message: string } | undefined {
  if (text.length > 1_500_000) return undefined;
  let first: { line?: number; column?: number; message: string } | undefined;
  // Decorators come in two incompatible styles (NestJS/Angular's legacy one, and the standard one): either will do.
  for (const decorators of ['decorators-legacy', ['decorators', { decoratorsBeforeExport: true }]] as ParserPlugin[]) {
    const plugins = pluginsFor(file, decorators);
    if (!plugins) return undefined;
    try {
      const ast = parse(text, {
        sourceType: 'unambiguous',
        allowReturnOutsideFunction: true,
        allowAwaitOutsideFunction: true,
        allowImportExportEverywhere: true,
        allowUndeclaredExports: true,
        // Unexpected tokens still throw; what is recovered is listed, and scope rules (a name declared twice) are left
        // to the compiler: TypeScript overloads and declaration merging make them its call, not the parser's.
        errorRecovery: true,
        plugins,
      });
      const real = (ast.errors ?? []).find((err) => !SCOPE_ONLY.has(String((err as { reasonCode?: string }).reasonCode)));
      if (!real) return undefined;
      throw real;
    } catch (e) {
      const err = e as { message?: string; loc?: { line: number; column?: number } };
      first ??= { line: err.loc?.line, column: err.loc?.column, message: String(err.message ?? e).replace(/\s*\(\d+:\d+\)\s*$/, '') };
    }
  }
  return first;
}

/**
 * A message refusing a change that would leave the file unparsable, or undefined when it is fine (or the file is not
 * JS/TS, did not parse before the change either, or this exact content was refused once already).
 */
export function syntaxBroken(file: string, before: string | undefined, after: string, shown = file): string | undefined {
  if (!pluginsFor(file, 'decorators-legacy')) return undefined;
  if (before !== undefined && syntaxError(file, before)) return undefined;
  const found = firstSyntaxError(file, after);
  if (!found) return undefined;
  const problem = `line ${found.line ?? '?'}: ${found.message}`;
  const hash = createHash('sha1').update(after).digest('hex');
  const seen = refused.get(file) ?? new Set<string>();
  if (seen.has(hash)) return undefined;
  seen.add(hash);
  refused.set(file, seen);
  const excerpt = syntaxExcerpt(after, found.line, found.column);
  return (
    `Not changed: ${shown} would not parse after this change (${problem}). Nothing was saved. ` +
    (excerpt ? `Line ${found.line} as sent: ${excerpt} ` : '') +
    'Fix the syntax in your change (a missing bracket, comma or quote, or JSX in a .ts file) and send it again.'
  );
}
