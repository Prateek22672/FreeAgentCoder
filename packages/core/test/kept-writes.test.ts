import { describe, expect, it } from 'vitest';
import { Agent } from '../src/agent/agent';
import { PermissionPolicy } from '../src/agent/permissions';
import { requestView, wholeReadInView } from '../src/agent/view';
import { ModelRouter } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import type { Message } from '../src/types';
import type { Tool } from '../src/tools/types';
import { MemoryWorkspace } from '../src/workspace/memory';
import { call, collect, say, ScriptedProvider, type Step } from './helpers';

const step = (id: string, name: string, args: Record<string, unknown>, content: string): Message[] => [
  { role: 'assistant', content: '', toolCalls: [{ id, name, args }] },
  { role: 'tool', toolCallId: id, name, content },
];
const argsOf = (view: Message[], id: string) => view.flatMap((m) => (m.role === 'assistant' ? (m.toolCalls ?? []) : [])).find((c) => c.id === id)!.args;
const resultOf = (view: Message[], id: string) => (view.find((m) => m.role === 'tool' && m.toolCallId === id) as { content: string }).content;

describe('a file the agent wrote stays in view like one it read (28 Nov: types.ts read back four times)', () => {
  const types = `export interface Booking {\n  id: string;\n  pet: string;\n}\n${'// x\n'.repeat(60)}`;

  it('keeps the text of a recent small write after two more steps', () => {
    const history = [
      ...step('w', 'write_file', { path: 'src/types.ts', content: types }, 'Created src/types.ts.'),
      ...step('r1', 'read_file', { path: 'a.ts' }, '1\ta'),
      ...step('r2', 'read_file', { path: 'b.ts' }, '1\tb'),
      ...step('r3', 'read_file', { path: 'c.ts' }, '1\tc'),
    ];
    expect(argsOf(requestView(history), 'w').content).toBe(types);
  });

  it('says which later edits its text does not show', () => {
    const history = [
      ...step('w', 'write_file', { path: 'src/types.ts', content: types }, 'Created src/types.ts.'),
      ...step('e', 'edit_file', { path: 'src/types.ts', old_string: 'pet', new_string: 'petName' }, 'Edited src/types.ts.'),
      ...step('r1', 'read_file', { path: 'a.ts' }, '1\ta'),
      ...step('r2', 'read_file', { path: 'b.ts' }, '1\tb'),
    ];
    const view = requestView(history);
    expect(argsOf(view, 'w').content).toBe(types);
    expect(resultOf(view, 'w')).toMatch(/^\[src\/types\.ts as written at step 1 .*before your edits at step 2/);
  });

  it('still takes out an old write too big to keep', () => {
    const big = 'x'.repeat(40_000);
    const history = [
      ...step('w', 'write_file', { path: 'src/big.ts', content: big }, 'Created src/big.ts.'),
      ...step('r1', 'read_file', { path: 'a.ts' }, '1\ta'),
      ...step('r2', 'read_file', { path: 'b.ts' }, '1\tb'),
      ...step('r3', 'read_file', { path: 'c.ts' }, '1\tc'),
    ];
    expect(argsOf(requestView(history), 'w').content).toBeUndefined();
  });

  it('takes it out once ten steps have passed', () => {
    const later = Array.from({ length: 10 }, (_, i) => step(`c${i}`, 'run_command', { command: `echo ${i}` }, String(i))).flat();
    const history = [...step('w', 'write_file', { path: 'src/types.ts', content: types }, 'Created src/types.ts.'), ...later];
    expect(argsOf(requestView(history), 'w').content).toBeUndefined();
  });

  it('lets a written file be read when asked (a write has no line numbers to edit by)', () => {
    const history = step('w', 'write_file', { path: 'src/types.ts', content: types }, 'Created src/types.ts.');
    expect(wholeReadInView(history, 'src/types.ts')).toBeUndefined();
  });

  it('counts writes against the same room as reads, so a read pushed out is not said to be in view', () => {
    const page = 'p'.repeat(9_000);
    const history = [
      ...step('r', 'read_file', { path: 'src/old.ts' }, 'o'.repeat(9_000)),
      ...step('w1', 'write_file', { path: 'src/a.tsx', content: page }, 'Created src/a.tsx.'),
      ...step('w2', 'write_file', { path: 'src/b.tsx', content: page }, 'Created src/b.tsx.'),
      ...step('w3', 'write_file', { path: 'src/c.tsx', content: page }, 'Created src/c.tsx.'),
    ];
    // 3 x 9,000 of writes leave no room for the 9,000-character read within 28,000.
    expect(wholeReadInView(history, 'src/old.ts')).toBeUndefined();
  });
});

describe('a look-up the task was not given is run, not refused (28 Nov: three grep refusals a build)', () => {
  function agentWith(script: Step[], only: string[]) {
    const provider = new ScriptedProvider(script);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({ '/src/app.ts': 'const total = 1;\n' }),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    return { agent, provider, only };
  }

  it('runs grep for a task offered only reading and writing', async () => {
    const { agent, provider, only } = agentWith([call('grep', { pattern: 'total' }), say('done')], ['read_file', 'write_file']);
    const events = await collect(agent.run('find total', { tools: only }));
    const end = events.find((e) => e.type === 'tool_end') as { result: { isError?: boolean; content: string } };
    expect(end.result.isError).toBeFalsy();
    expect(end.result.content).toContain('app.ts');
    expect(provider.requests.length).toBe(2);
  });

  it('still refuses a tool that changes things', async () => {
    const { agent, only } = agentWith([call('write_file', { path: 'x.ts', content: 'x' }), say('done')], ['read_file']);
    const events = await collect(agent.run('look', { tools: only }));
    const end = events.find((e) => e.type === 'tool_end') as { result: { isError?: boolean; content: string } };
    expect(end.result.isError).toBe(true);
    expect(end.result.content).toContain('not available for this task');
  });

  it('runs nothing for a task given no tools (a question answered from knowledge)', async () => {
    const { agent, only } = agentWith([call('grep', { pattern: 'total' }), say('done')], []);
    const events = await collect(agent.run('what is a closure', { tools: only }));
    const end = events.find((e) => e.type === 'tool_end') as { result: { isError?: boolean } } | undefined;
    expect(end?.result.isError ?? true).toBe(true);
  });
});

describe("create_project's definition leaves the requests once the project is set up", () => {
  it('is sent until it has run, and not after', async () => {
    const made: Tool = {
      name: 'create_project',
      description: 'Set up a project.',
      parameters: { type: 'object', properties: {}, required: [] },
      kind: 'exec',
      label: () => 'Set up',
      prepare: async () => ({ run: async () => ({ content: 'Set up.' }) }),
    } as Tool;
    const provider = new ScriptedProvider([call('create_project', {}), call('read_file', { path: 'src/app.ts' }), say('done')]);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({ '/src/app.ts': 'const a = 1;\n' }),
      tools: [...fileTools(), made],
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    await collect(agent.run('make an app'));
    const names = (n: number) => (provider.requests[n]!.tools ?? []).map((t: { name: string }) => t.name);
    expect(names(0)).toContain('create_project');
    expect(names(1)).not.toContain('create_project');
    expect(names(2)).not.toContain('create_project');
  });
});
