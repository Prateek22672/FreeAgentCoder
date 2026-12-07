import { beforeEach, describe, expect, it } from 'vitest';
import { CheckpointStore, FileReadTracker } from '../src/agent/state';
import { locate, similarity } from '../src/tools/edit';
import { fileTools } from '../src/tools/index';
import { isPrepared, type Tool, type ToolContext, type ToolResult } from '../src/tools/types';
import { validateArgs } from '../src/tools/schema';
import { MemoryWorkspace } from '../src/workspace/memory';

// Edits that fail to match (9 Nov audit #5: 2–11 misses a run, 12 refused saves in run 5), with the mechanisms the
// Cline / Roo study ranked first: several blocks in one call, two more "exactly one place" rules, a line hint.
const APP = [
  "import express from 'express';",
  "import { router } from './routes';",
  '',
  'const app = express();',
  'app.use(express.json());',
  "app.use('/api/expenses', router);",
  '',
  'export function start(port: number) {',
  '  const server = app.listen(port, () => {',
  "    console.log('listening on port ' + port);",
  '  });',
  '  return server;',
  '}',
  '',
].join('\n');

let ws: MemoryWorkspace;
let ctx: ToolContext;
const tools = Object.fromEntries(fileTools().map((t) => [t.name, t])) as Record<string, Tool>;

async function run(name: string, raw: Record<string, unknown>): Promise<ToolResult> {
  const tool = tools[name]!;
  const { value, errors } = validateArgs(tool.parameters, raw);
  if (errors.length) throw new Error(errors.join('; '));
  const prepared = await tool.prepare(value, ctx);
  return isPrepared(prepared) ? prepared.run() : prepared;
}

beforeEach(async () => {
  ws = new MemoryWorkspace({ '/server/app.ts': APP });
  ctx = { workspace: ws, signal: new AbortController().signal, files: new FileReadTracker(), checkpoints: new CheckpointStore(), todos: { get: () => [], set: () => undefined } };
  await run('read_file', { path: 'server/app.ts' });
});

describe('several changes to one file in one call', () => {
  it('applies every block, in any order, each found on its own', async () => {
    const r = await run('edit_file', {
      path: 'server/app.ts',
      edits: [
        { old_string: "console.log('listening on port ' + port);", new_string: 'console.log(`API on ${port}`);' },
        { old_string: "import { router } from './routes';", new_string: "import { router } from './routes/index.js';" },
      ],
    });
    expect(r.isError).toBeFalsy();
    expect(r.content).toContain('2 of 2 blocks applied');
    const file = await ws.readFile('/server/app.ts');
    expect(file).toContain("from './routes/index.js'");
    expect(file).toContain('console.log(`API on ${port}`);');
  });

  it('applies the blocks that fit and names the one that did not', async () => {
    const r = await run('edit_file', {
      path: 'server/app.ts',
      edits: [
        { old_string: 'app.use(express.json());', new_string: 'app.use(express.json({ limit: "1mb" }));' },
        { old_string: 'app.use(cors());', new_string: 'app.use(cors({ origin: true }));' },
      ],
    });
    expect(r.isError).toBeFalsy();
    expect(r.summary).toBe('1 of 2 blocks');
    expect(r.content).toContain('Not applied:');
    expect(r.content).toContain('Block 2:');
    expect(await ws.readFile('/server/app.ts')).toContain('limit: "1mb"');
  });

  it('refuses blocks that overlap, and changes nothing when none fit', async () => {
    const overlap = await run('edit_file', {
      path: 'server/app.ts',
      edits: [
        { old_string: 'const app = express();\napp.use(express.json());', new_string: 'const app = express();' },
        { old_string: 'app.use(express.json());', new_string: '' },
      ],
    });
    expect(overlap.content).toContain('overlaps block 1');
    const none = await run('edit_file', { path: 'server/app.ts', edits: [{ old_string: 'nothing like this', new_string: 'x' }] });
    expect(none.isError).toBe(true);
    expect(none.content).toContain('No change was made');
  });
});

describe('matching that forgives what a free model gets wrong, one place or nothing', () => {
  it('matches the middle of a block with a word wrong, anchored on its first and last lines', () => {
    const wrong = ['  const server = app.listen(port, () => {', "    console.log('listening at port ' + port);", '  });'].join('\n');
    const found = locate(APP, wrong, '  return app.listen(port);');
    expect('error' in found).toBe(false);
    if (!('error' in found)) expect(found.how).toContain('the middle lines');
  });

  it('never matches a middle that is far off', () => {
    const far = ['  const server = app.listen(port, () => {', '    process.exit(1);', '  });'].join('\n');
    expect('error' in locate(APP, far, 'x')).toBe(true);
    expect(similarity('abc', 'abc')).toBe(1);
    expect(similarity('kitten', 'sitting')).toBeCloseTo(1 - 3 / 7);
  });

  it('picks the occurrence near a start_line hint when the text appears twice', () => {
    const text = 'a\nreturn x;\nb\n' + 'z\n'.repeat(60) + 'return x;\n';
    const found = locate(text, 'return x;', 'return y;', { near: 64 });
    expect('error' in found).toBe(false);
    if (!('error' in found)) expect(text.slice(0, found.index).split('\n').length).toBe(64);
    expect('error' in locate(text, 'return x;', 'return y;')).toBe(true);
  });
});
