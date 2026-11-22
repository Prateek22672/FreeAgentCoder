import { beforeEach, describe, expect, it } from 'vitest';
import { CheckpointStore, FileReadTracker } from '../src/agent/state';
import { fileTools } from '../src/tools/index';
import { isPrepared, type Tool, type ToolContext, type ToolResult } from '../src/tools/types';
import { validateArgs } from '../src/tools/schema';
import { MemoryWorkspace } from '../src/workspace/memory';
import type { Todo } from '../src/types';
import { omittedNote } from '../src/util/text';

let ws: MemoryWorkspace;
let ctx: ToolContext;
let todos: Todo[];
const tools = Object.fromEntries(fileTools().map((t) => [t.name, t])) as Record<string, Tool>;

async function run(name: string, raw: Record<string, unknown>): Promise<ToolResult> {
  const tool = tools[name]!;
  const { value, errors } = validateArgs(tool.parameters, tool.normalize ? tool.normalize(raw) : raw);
  if (errors.length) throw new Error(errors.join('; '));
  const prepared = await tool.prepare(value, ctx);
  return isPrepared(prepared) ? prepared.run() : prepared;
}

beforeEach(() => {
  ws = new MemoryWorkspace({
    '/src/app.ts': 'export function add(a: number, b: number) {\n  return a + b;\n}\n\nexport const x = 1;\nexport const y = 1;\n',
    '/src/util/helpers.ts': 'export const helper = () => "TODO: implement";\n',
    '/crlf.txt': 'one\r\ntwo\r\nthree\r\n',
    '/dist/bundle.js': 'TODO in build output',
    '/package-lock.json': '{"TODO": true}',
    '/.gitignore': 'secret/\n*.log\n',
    '/secret/key.txt': 'TODO hidden',
    '/debug.log': 'TODO log',
    '/README.md': '# Demo\nTODO: docs\n',
  });
  todos = [];
  ctx = {
    workspace: ws,
    signal: new AbortController().signal,
    files: new FileReadTracker(),
    checkpoints: new CheckpointStore(),
    todos: { get: () => todos, set: (t) => (todos = t) },
  };
});

describe('read_file', () => {
  it('returns numbered lines', async () => {
    const r = await run('read_file', { path: 'src/app.ts' });
    expect(r.content.split('\n')[0]).toBe('1\texport function add(a: number, b: number) {');
    expect(r.summary).toBe('6 lines');
  });
  it('pages a long file with offset/limit', async () => {
    await ws.writeFile('/src/long.ts', Array.from({ length: 400 }, (_, i) => `export const v${i} = ${i};`).join('\n') + '\n');
    const r = await run('read_file', { path: 'src/long.ts', offset: 2, limit: 2 });
    expect(r.content).toContain('2\texport const v1 = 1;');
    expect(r.content).toContain('Continue with offset=4');
  });
  it('tells a model reading one long file in pieces again and again to search instead (22 Nov: a stylesheet read 15 times)', async () => {
    await ws.writeFile('/src/big.css', Array.from({ length: 900 }, (_, i) => `.rule-${i} { color: red; }`).join('\n') + '\n');
    const notes: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const r = await run('read_file', { path: 'src/big.css', offset: 1 + i * 100, limit: 100 });
      notes.push(r.content.startsWith('[src/big.css read in pieces'));
    }
    expect(notes).toEqual([false, false, false, true]);
  });
  it('reads a short file whole even when a range is asked, saying so (22 Nov: a 290-line form read 23 times in windows)', async () => {
    const r = await run('read_file', { path: 'src/app.ts', offset: 2, limit: 2 });
    expect(r.content).toMatch(/^\(whole file, 6 lines: a file this short is read whole/);
    expect(r.content).toContain('1\texport function add');
    expect(r.content).toContain('6\texport const y = 1;');
  });
  it('suggests near-miss file names', async () => {
    const r = await run('read_file', { path: 'src/App.ts' });
    expect(r.isError).toBe(true);
    expect(r.content).toContain('Did you mean: src/app.ts');
  });
});

describe('edit_file', () => {
  it('refuses to edit a file that was not read, and hands it over so the next try can', async () => {
    const r = await run('edit_file', { path: 'src/app.ts', old_string: 'a + b', new_string: 'a - b' });
    expect(r.isError).toBe(true);
    expect(r.content).toContain('already exists and you had not read it, so nothing was changed. Here it is now');
    expect(r.content).toContain('2\t  return a + b;');
    expect(await ws.readFile('/src/app.ts')).toContain('a + b');
    // The refusal counted as reading it.
    const again = await run('edit_file', { path: 'src/app.ts', old_string: 'a + b', new_string: 'a - b' });
    expect(again.isError).toBeFalsy();
  });

  it('replaces a unique match and shows the region', async () => {
    await run('read_file', { path: 'src/app.ts' });
    const r = await run('edit_file', { path: 'src/app.ts', old_string: 'return a + b;', new_string: 'return a - b;' });
    expect(r.isError).toBeFalsy();
    expect(await ws.readFile('/src/app.ts')).toContain('return a - b;');
    expect(r.content).toContain('2\t  return a - b;');
  });

  it('rejects ambiguous matches with line numbers, or replaces all', async () => {
    await run('read_file', { path: 'src/app.ts' });
    const ambiguous = await run('edit_file', { path: 'src/app.ts', old_string: '= 1;', new_string: '= 2;' });
    expect(ambiguous.content).toContain('appears 2 times');
    expect(ambiguous.content).toContain('lines 5, 6');
    const all = await run('edit_file', { path: 'src/app.ts', old_string: '= 1;', new_string: '= 2;', replace_all: true });
    expect(all.isError).toBeFalsy();
    expect(await ws.readFile('/src/app.ts')).not.toContain('= 1;');
  });

  it('applies an edit whose only difference is spacing inside a line, at the one place it fits', async () => {
    await run('read_file', { path: 'src/app.ts' });
    const r = await run('edit_file', { path: 'src/app.ts', old_string: 'return  a + b;', new_string: 'return a * b;' });
    expect(r.isError).toBeFalsy();
    expect(r.content).toContain('matched after evening out spacing');
    expect(await ws.readFile('/src/app.ts')).toContain('  return a * b;');
  });

  it('accepts old_string pasted with line-number prefixes', async () => {
    await run('read_file', { path: 'src/app.ts' });
    const r = await run('edit_file', { path: 'src/app.ts', old_string: '2\t  return a + b;', new_string: '2\t  return a * b;' });
    expect(r.isError).toBeFalsy();
    expect(await ws.readFile('/src/app.ts')).toContain('  return a * b;');
  });

  it('keeps CRLF line endings', async () => {
    await run('read_file', { path: 'crlf.txt' });
    await run('edit_file', { path: 'crlf.txt', old_string: 'two\nthree', new_string: 'TWO\nTHREE' });
    expect(await ws.readFile('/crlf.txt')).toBe('one\r\nTWO\r\nTHREE\r\n');
  });

  it('detects files changed on disk after reading', async () => {
    await run('read_file', { path: 'src/app.ts' });
    await ws.writeFile('/src/app.ts', 'changed by someone else');
    const r = await run('edit_file', { path: 'src/app.ts', old_string: 'changed', new_string: 'x' });
    expect(r.content).toContain('modified on disk');
  });

  it('records a checkpoint that undo restores', async () => {
    const store = ctx.checkpoints as CheckpointStore;
    store.beginTurn();
    await run('read_file', { path: 'src/app.ts' });
    const before = await ws.readFile('/src/app.ts');
    await run('edit_file', { path: 'src/app.ts', old_string: 'a + b', new_string: 'a - b' });
    await run('write_file', { path: 'src/new.ts', content: 'export const added = 1;\n' });
    // What each was before this turn: a tool may replace what the turn itself created, never what was there.
    expect(store.before('/src/app.ts')).toBe(before);
    expect(store.before('/src/new.ts')).toBeNull();
    expect(store.before('/src/untouched.ts')).toBeUndefined();
    const undone = await store.undo(ws);
    expect(undone?.restored).toEqual(['/src/app.ts']);
    expect(undone?.deleted).toEqual(['/src/new.ts']);
    expect(await ws.readFile('/src/app.ts')).toBe(before);
    expect(await ws.stat('/src/new.ts')).toBeNull();
  });
});

describe('write_file', () => {
  it('creates new files and requires a read before overwriting', async () => {
    const created = await run('write_file', { path: 'src/new/file.ts', content: 'hi\n' });
    expect(created.content).toContain('Created src/new/file.ts');
    const blocked = await run('write_file', { path: 'src/app.ts', content: 'x' });
    expect(blocked.isError).toBe(true);
  });

  it('saves a code file escaped twice with real line breaks when that is certain, refuses it when not, and writes one that only mentions "\\n"', async () => {
    // As a real task sent its API client three times: the whole file on one line, every break the two characters \n.
    const lines = Array.from({ length: 12 }, (_, i) => `export const route${i} = '/api/items/${i}';`);
    const repaired = await run('write_file', { path: 'src/lib/api.ts', content: lines.join('\\n') });
    expect(repaired.isError).toBeFalsy();
    expect(repaired.content).toContain('escaped twice');
    expect(await ws.readFile('/src/lib/api.ts')).toBe(`${lines.join('\n')}\n`);
    // The whole file as one quoted string, with a line break only at its end: the same.
    const quoted = await run('write_file', { path: 'src/lib/quoted.ts', content: `${JSON.stringify(`${lines.join('\n')}\n`)}\n` });
    expect(quoted.isError).toBeFalsy();
    expect(await ws.readFile('/src/lib/quoted.ts')).toBe(`${lines.join('\n')}\n`);
    // Undone it still would not parse: refused, as before.
    const broken = [...lines.slice(0, 11), 'export const = ;'].join('\\n');
    const refused = await run('write_file', { path: 'src/lib/broken.ts', content: broken });
    expect(refused.isError).toBe(true);
    expect(refused.content).toMatch(/one line of \d+ characters with 11 "\\n".*real line breaks/);
    expect(await ws.stat('/src/lib/broken.ts')).toBeFalsy();
    const fine = await run('write_file', { path: 'src/lib/split.ts', content: `export const lines = (s: string) => s.split('\\n');\nexport const join = (a: string[]) => a.join('\\n');\n` });
    expect(fine.isError).toBeFalsy();
    expect(await ws.readFile('/src/lib/split.ts')).toContain("s.split('\\n')");
  });

  it('refuses a server in an app the person asked to be front end only, and writes it when they did not (22 Nov)', async () => {
    const server = "import express from 'express';\nconst app = express();\napp.listen(4000, () => console.log('Server running on port 4000'));\n";
    ctx = { ...ctx, request: 'Make a small app for a home tuition teacher. Front end only, save in the browser.' };
    const refused = await run('write_file', { path: 'server.ts', content: server });
    expect(refused.isError).toBe(true);
    expect(refused.content).toContain('the person asked for a front end only, and server.ts starts a server');
    expect(await ws.stat('/server.ts')).toBeFalsy();
    // The app's own code is written as ever.
    expect((await run('write_file', { path: 'src/lib/store.ts', content: 'export const KEY = "fees";\n' })).isError).toBeFalsy();
    ctx = { ...ctx, request: 'A tuition app with a database and sign-in.' };
    expect((await run('write_file', { path: 'server.ts', content: server })).isError).toBeFalsy();
  });

  it("refuses the history's note for text left out, sent back as a file's content or an edit's text", async () => {
    // 15 Nov: "[8830 characters omitted]" came back as write_file content three times in one task (copied from the history).
    for (const content of ['[8830 characters omitted]', omittedNote(8830)]) {
      const refused = await run('write_file', { path: 'src/pages/Inventory.tsx', content });
      expect(refused.isError).toBe(true);
      expect(refused.content).toContain('stands in the history for text left out');
    }
    // In a .css file the parser would not have caught it.
    const css = await run('write_file', { path: 'src/styles.css', content: omittedNote(1200) });
    expect(css.isError).toBe(true);
    expect(await ws.stat('/src/styles.css')).toBeFalsy();
    // Text copied from a shortened read: the part between is missing.
    const copied = await run('write_file', { path: 'src/big.ts', content: 'export const a = 1;\n\n… [3000 characters omitted] …\n\nexport const z = 26;\n' });
    expect(copied.content).toContain('the part it stands for is missing');
    const edit = await run('edit_file', { path: 'src/app.ts', old_string: '[523 characters omitted]', new_string: 'x' });
    expect(edit.isError).toBe(true);
    expect(edit.content).toContain('old_string you sent');
  });

  it('shows the line it could not parse, as it was sent', async () => {
    const sent = "import { useState, useMemo } from 'react';\nexport function Cart() {\n  const [open, setOpen] = useState(false)\n  return <div>{open ? 'a' : 'b'</div>;\n}\n";
    const refused = await run('write_file', { path: 'src/Cart.tsx', content: sent });
    expect(refused.isError).toBe(true);
    expect(refused.content).toMatch(/Line 4 as sent: .*⟨here⟩/);
  });

  it('refuses a code file whose line breaks were lost, once, and takes the same content sent again', async () => {
    // 15 Nov: whole files came with no line breaks at all; with semicolons they parsed and were saved as one line, and a
    // `//` comment on that line hid everything after it.
    const lost = "import { create } from 'zustand'; // the shop's state\nexport interface Item { id: string; name: string; } export const useStore = create(() => ({ items: [] as Item[] })); export function total(items: Item[]) { return items.length; } export const SHOP = 'One Gram Jewellery';".replace('\n', ' ');
    const refused = await run('write_file', { path: 'src/lib/store.ts', content: lost });
    expect(refused.isError).toBe(true);
    expect(refused.content).toContain('its line breaks were lost');
    expect(await ws.stat('/src/lib/store.ts')).toBeFalsy();
    // Sent again unchanged (a file that really is one line): written, so the guard never blocks for good.
    expect((await run('write_file', { path: 'src/lib/store.ts', content: lost })).isError).toBeFalsy();
  });

  it('takes off a code fence around a whole file, and a first line that is only its path', async () => {
    const body = "export const a = 1;\nexport const b = 2;\n";
    const fenced = await run('write_file', { path: 'src/fenced.ts', content: '```ts\n' + body + '```' });
    expect(fenced.isError).toBeFalsy();
    expect(fenced.content).toContain('fence around the content was taken off');
    expect(await ws.readFile('/src/fenced.ts')).toBe(body);
    const pathed = await run('write_file', { path: 'src/pathed.ts', content: 'src/pathed.ts\n' + body });
    expect(await ws.readFile('/src/pathed.ts')).toBe(body);
    expect(pathed.content).toContain("first line was only the file's path");
    // A path as a comment is a header people write: kept.
    await run('write_file', { path: 'src/header.ts', content: '// src/header.ts\n' + body });
    expect(await ws.readFile('/src/header.ts')).toBe('// src/header.ts\n' + body);
    // In markdown a fence is content.
    await run('write_file', { path: 'notes.md', content: '```ts\n' + body + '```' });
    expect(await ws.readFile('/notes.md')).toContain('```ts');
  });

  it("keeps the starter's line passing every server type to the client, unless the same change is sent again", async () => {
    const passOn = "/** The server's answer types, passed on. */\nexport type * from '../../../server/src/shared/api';\n";
    await run('write_file', { path: 'client/src/shared/api.ts', content: passOn });
    await run('read_file', { path: 'client/src/shared/api.ts' });
    // As a real task rewrote it: a list of names, which dropped the ones sign-in used.
    const list = "export type { ListAnswer, Expense, Budget } from '../../../server/src/shared/api';\n";
    const refused = await run('write_file', { path: 'client/src/shared/api.ts', content: list });
    expect(refused.isError).toBe(true);
    expect(refused.content).toContain('Keep that line; add or change types in server/src/shared/api.ts only.');
    const edited = await run('edit_file', { path: 'client/src/shared/api.ts', old_string: "export type * from '../../../server/src/shared/api';", new_string: list.trim() });
    expect(edited.isError).toBe(true);
    // Keeping the line is fine, and the same rewrite sent again goes through: the rule never blocks for good.
    const kept = await run('edit_file', { path: 'client/src/shared/api.ts', old_string: '/** The server', new_string: '/** All the server' });
    expect(kept.isError).toBeFalsy();
    await run('read_file', { path: 'client/src/shared/api.ts' });
    expect((await run('write_file', { path: 'client/src/shared/api.ts', content: list })).isError).toBeFalsy();
  });
});

describe('search tools', () => {
  it('grep skips .gitignored, build output and lockfiles', async () => {
    const r = await run('grep', { pattern: 'TODO' });
    expect(r.content).toContain('src/util/helpers.ts:1:');
    expect(r.content).toContain('README.md:2:');
    expect(r.content).not.toContain('secret');
    expect(r.content).not.toContain('debug.log');
    expect(r.content).not.toContain('dist/');
    expect(r.content).not.toContain('package-lock');
  });
  it('grep falls back to literal search for invalid regex', async () => {
    const r = await run('grep', { pattern: 'add(a', output: 'files' });
    expect(r.content).toContain('plain text');
    expect(r.content).toContain('src/app.ts');
  });
  it('glob matches names at any depth when the pattern has no slash', async () => {
    const r = await run('glob', { pattern: '*.ts' });
    expect(r.content.split('\n').sort()).toEqual(['src/app.ts', 'src/util/helpers.ts']);
  });
  it('list_dir shows a tree without expanding heavy folders', async () => {
    const r = await run('list_dir', {});
    expect(r.content).toContain('  src/');
    expect(r.content).toContain('    util/');
    expect(r.content).toContain('dist/  (not expanded)');
  });
});

describe('todo_write', () => {
  it('normalizes loose status values', async () => {
    const r = await run('todo_write', { todos: [{ content: 'a', status: 'done' }, { task: 'b', status: 'in-progress' }, 'c'] });
    expect(todos).toEqual([
      { content: 'a', status: 'completed' },
      { content: 'b', status: 'in_progress' },
      { content: 'c', status: 'pending' },
    ]);
    expect(r.content).toContain('1/3 done');
  });
});

describe('edit_file by line numbers', () => {
  it('replaces lines as read_file numbered them', async () => {
    await run('read_file', { path: 'src/app.ts' });
    const r = await run('edit_file', { path: 'src/app.ts', start_line: 2, end_line: 2, new_string: '  return a * b;' });
    expect(r.isError).toBeFalsy();
    expect(await ws.readFile('/src/app.ts')).toBe('export function add(a: number, b: number) {\n  return a * b;\n}\n\nexport const x = 1;\nexport const y = 1;\n');
    expect(r.content).toContain('2\t  return a * b;');
  });

  it('keeps CRLF files CRLF and deletes lines with an empty new_string', async () => {
    await run('read_file', { path: 'crlf.txt' });
    await run('edit_file', { path: 'crlf.txt', start_line: 2, new_string: '' });
    expect(await ws.readFile('/crlf.txt')).toBe('one\r\nthree\r\n');
  });

  it('allows numbers above an edit that added lines, and moves those below by what it added (21 Nov: refused three times)', async () => {
    await run('read_file', { path: 'src/app.ts' });
    await run('edit_file', { path: 'src/app.ts', start_line: 5, new_string: 'export const x = 1;\nexport const z = 3;' });
    const above = await run('edit_file', { path: 'src/app.ts', start_line: 2, new_string: '  return b + a;' });
    expect(above.isError).toBeFalsy();
    // Line 6 as read is line 7 now: the edit lands on it, and says so.
    const below = await run('edit_file', { path: 'src/app.ts', start_line: 6, new_string: 'export const y = 2;' });
    expect(below.isError).toBeFalsy();
    expect(below.content).toContain('lines 6-6 as you read them: earlier edits in this file moved them to 7-7');
    expect(await ws.readFile('/src/app.ts')).toContain('export const z = 3;\nexport const y = 2;\n');
    // The line an edit rewrote has no sure place: refused with the lines as they are now.
    const rewritten = await run('edit_file', { path: 'src/app.ts', start_line: 5, new_string: 'export const x = 9;' });
    expect(rewritten.isError).toBe(true);
    expect(rewritten.content).toContain('may have moved');
    await run('read_file', { path: 'src/app.ts' });
    const again = await run('edit_file', { path: 'src/app.ts', start_line: 5, new_string: 'export const x = 9;' });
    expect(again.isError).toBeFalsy();
  });

  it('keeps refusing when an earlier change moved lines by an amount it does not know', async () => {
    await run('read_file', { path: 'src/app.ts' });
    ctx.files.markLinesMoved('/src/app.ts', 1);
    const r = await run('edit_file', { path: 'src/app.ts', start_line: 6, new_string: 'export const y = 2;' });
    expect(r.isError).toBe(true);
    expect(r.content).toContain('may have moved');
  });

  it('takes start_line as a hint when old_string is not on those lines, and finds it nearby', async () => {
    await run('read_file', { path: 'src/app.ts' });
    const r = await run('edit_file', { path: 'src/app.ts', start_line: 1, old_string: 'return a + b;', new_string: 'return a - b;' });
    expect(r.isError).toBeFalsy();
    expect(await ws.readFile('/src/app.ts')).toContain('  return a - b;');
    const missing = await run('edit_file', { path: 'src/app.ts', start_line: 1, old_string: 'return nothing;', new_string: 'x' });
    expect(missing.isError).toBe(true);
    expect(missing.content).toContain('was not found');
  });

  it('refuses line numbers for a file that was never read', async () => {
    const r = await run('edit_file', { path: 'src/app.ts', start_line: 1, new_string: 'x' });
    expect(r.isError).toBe(true);
  });
});
