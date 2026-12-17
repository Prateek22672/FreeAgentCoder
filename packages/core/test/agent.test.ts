import { describe, expect, it } from 'vitest';
import { Agent, finishedReplyFrom, movesOn } from '../src/agent/agent';
import { PermissionPolicy, type ApprovalRequest } from '../src/agent/permissions';
import { ModelRouter } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import type { Message, ToolMessage } from '../src/types';
import { MemoryWorkspace } from '../src/workspace/memory';
import { call, calls, collect, say, ScriptedProvider, type Step } from './helpers';

function setup(script: Step[], opts: { mode?: 'ask' | 'auto-edit' | 'auto'; approve?: (r: ApprovalRequest) => Promise<{ allow: boolean; feedback?: string }>; maxContextTokens?: number; files?: Record<string, string> } = {}) {
  const provider = new ScriptedProvider(script);
  const ws = new MemoryWorkspace(opts.files ?? { '/src/app.ts': 'const greeting = "hello";\nconsole.log(greeting);\n' });
  const agent = new Agent({
    router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
    workspace: ws,
    tools: fileTools(),
    systemPrompt: 'test',
    permissions: new PermissionPolicy(opts.mode ?? 'auto-edit'),
    approve: opts.approve as never,
    maxContextTokens: opts.maxContextTokens,
  });
  return { provider, ws, agent };
}

/** Every tool call in history must have exactly one result right after it (providers reject anything else). */
function assertValidHistory(messages: Message[]) {
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i]!;
    if (m.role !== 'assistant' || !m.toolCalls?.length) continue;
    const results = messages.slice(i + 1, i + 1 + m.toolCalls.length) as ToolMessage[];
    expect(results.map((r) => r.role)).toEqual(m.toolCalls.map(() => 'tool'));
    expect(results.map((r) => r.toolCallId)).toEqual(m.toolCalls.map((c) => c.id));
  }
}

describe('Agent loop', () => {
  it('reads, edits and reports back', async () => {
    const { agent, ws, provider } = setup([
      call('read_file', { path: 'src/app.ts' }),
      call('edit_file', { path: 'src/app.ts', old_string: '"hello"', new_string: '"hi there"' }),
      say('Changed the greeting in src/app.ts:1.'),
    ]);
    const events = await collect(agent.run('Change the greeting to "hi there"'));
    expect(await ws.readFile('/src/app.ts')).toContain('"hi there"');
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed', steps: 3 });
    expect(events.filter((e) => e.type === 'tool_end')).toHaveLength(2);
    expect(provider.remaining).toBe(0);
    assertValidHistory(agent.messages);
    // The model saw the tool result of its read before editing.
    const second = provider.requests[1]!.messages;
    expect((second.at(-1) as ToolMessage).content).toContain('1\tconst greeting');
  });

  it('asks for approval and passes the user feedback back when declined', async () => {
    const asked: ApprovalRequest[] = [];
    const { agent, ws, provider } = setup(
      [call('write_file', { path: 'notes.md', content: '# Notes' }), say('Okay, I will not create it.')],
      {
        mode: 'ask',
        approve: async (r) => {
          asked.push(r);
          return { allow: false, feedback: 'not now' };
        },
      },
    );
    const events = await collect(agent.run('make notes'));
    expect(asked[0]).toMatchObject({ tool: 'write_file', reason: 'changes files' });
    expect(asked[0]!.preview).toMatchObject({ type: 'diff', created: true, after: '# Notes' });
    expect(await ws.stat('/notes.md')).toBeNull();
    const result = provider.requests[1]!.messages.at(-1) as ToolMessage;
    expect(result.content).toContain('declined');
    expect(result.content).toContain('not now');
    expect(events.some((e) => e.type === 'tool_end' && e.denied)).toBe(true);
  });

  it('never asks the user to approve an edit that would fail anyway', async () => {
    let asked = 0;
    const { agent } = setup([call('edit_file', { path: 'src/app.ts', old_string: 'nope', new_string: 'x' }), say('done')], {
      mode: 'ask',
      approve: async () => {
        asked++;
        return { allow: true };
      },
    });
    await collect(agent.run('edit'));
    expect(asked).toBe(0);
  });

  it('turns bad calls into helpful tool errors instead of crashing', async () => {
    const { agent, provider } = setup([
      calls([
        ['no_such_tool', {}],
        ['read_file', {}],
      ]),
      say('ok'),
    ]);
    await collect(agent.run('x'));
    const msgs = provider.requests[1]!.messages;
    expect((msgs.at(-2) as ToolMessage).content).toContain('Unknown tool "no_such_tool"');
    expect((msgs.at(-1) as ToolMessage).content).toContain('missing required parameter "path"');
    assertValidHistory(agent.messages);
  });

  it('nudges a model that announces an action but does not act', async () => {
    const { agent, ws, provider } = setup([
      say('I found it. Let me update the file now.'),
      call('write_file', { path: 'out.txt', content: 'done' }),
      say('Created out.txt.'),
    ]);
    const events = await collect(agent.run('create out.txt'));
    expect(await ws.readFile('/out.txt')).toBe('done');
    expect(provider.requests[1]!.messages.at(-1)).toMatchObject({ role: 'user', synthetic: true });
    expect(events.at(-1)).toMatchObject({ reason: 'completed' });
  });

  it('breaks out of a loop of identical calls', async () => {
    const same = () => call('read_file', { path: 'src/app.ts' });
    const { agent, provider } = setup([same(), same(), same(), say('I am stuck on X.')]);
    await collect(agent.run('loop'));
    const last = provider.requests[3]!.messages.at(-1)!;
    expect(last).toMatchObject({ role: 'user', synthetic: true });
    expect(last.content).toContain('same tool call three times');
  });

  it('recovers tool calls written as text by weak models', async () => {
    const { agent, ws } = setup([
      () => ({ role: 'assistant', content: '<tool_call>{"name":"write_file","arguments":{"path":"a.txt","content":"A"}}</tool_call>' }),
      say('done'),
    ]);
    await collect(agent.run('write a.txt'));
    expect(await ws.readFile('/a.txt')).toBe('A');
  });

  it('keeps history valid when interrupted between tool calls', async () => {
    const controller = new AbortController();
    const { agent } = setup(
      [
        calls([
          ['write_file', { path: 'a.txt', content: 'A' }],
          ['write_file', { path: 'b.txt', content: 'B' }],
        ]),
      ],
      {
        mode: 'ask',
        approve: async () => {
          controller.abort();
          return { allow: true };
        },
      },
    );
    const events = await collect(agent.run('two files', { signal: controller.signal }));
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'aborted' });
    assertValidHistory(agent.messages);
    expect((agent.messages.at(-1) as ToolMessage).content).toContain('interrupted');
  });

  it('undo reverts the last turn and tells the model', async () => {
    const { agent, ws } = setup([call('write_file', { path: 'new.txt', content: 'x' }), say('made it')]);
    await collect(agent.run('make new.txt'));
    expect(await ws.stat('/new.txt')).not.toBeNull();
    const result = await agent.undo();
    expect(result?.deleted).toEqual(['/new.txt']);
    expect(await ws.stat('/new.txt')).toBeNull();
    expect(agent.messages.at(-1)!.content).toContain('reverted');
  });

  it('compacts automatically mid-task when the context outgrows the limit', async () => {
    let summaryRequest: { tools: unknown[]; text: string } | undefined;
    const { agent, provider } = setup(
      [
        calls([1, 2, 3, 4, 5].map((n) => ['read_file', { path: `big${n}.txt` }])),
        (req) => {
          summaryRequest = { tools: req.tools, text: req.messages[0]!.content };
          return { role: 'assistant', content: 'SUMMARY: the user asked to inspect big.txt; it was read.' };
        },
        say('Done after compaction.'),
      ],
      // Each read is sent cut to 8K characters, so it takes several to outgrow the limit.
      { maxContextTokens: 8_000, files: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`/big${n}.txt`, `${'x'.repeat(79)}\n`.repeat(400)])) },
    );
    const events = await collect(agent.run('inspect big.txt'));
    expect(events.some((e) => e.type === 'compacted' && e.kind === 'summary')).toBe(true);
    expect(summaryRequest?.tools).toEqual([]);
    expect(summaryRequest?.text).toContain('USER: inspect big.txt');
    const last = provider.requests.at(-1)!;
    expect(last.messages).toHaveLength(1);
    expect(last.messages[0]!.content).toContain('SUMMARY: the user asked to inspect big.txt');
    expect(last.messages[0]!.content).toContain('inspect big.txt'); // the request, verbatim
    expect(events.at(-1)).toMatchObject({ reason: 'completed' });
    assertValidHistory(agent.messages);
  });

  it('/compact summarizes on demand and keeps recent messages', async () => {
    const { agent } = setup([
      say('Hello! How can I help?'),
      say('Sure.'),
      () => ({ role: 'assistant', content: 'SUMMARY: greetings exchanged.' }),
    ]);
    await collect(agent.run('hi'));
    await collect(agent.run('thanks'));
    const events = await collect(agent.compact());
    expect(events.at(-1)).toMatchObject({ type: 'compacted', kind: 'summary' });
    expect(agent.messages[0]).toMatchObject({ role: 'user', synthetic: true });
    expect(agent.messages[0]!.content).toContain('SUMMARY: greetings exchanged.');
    expect(agent.messages.at(-1)!.content).toBe('Sure.');
  });

  it('pauses at the step limit', async () => {
    const provider = new ScriptedProvider([call('list_dir', {}), call('glob', { pattern: '*.ts' }), say('never reached')]);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 100_000 }]),
      workspace: new MemoryWorkspace({ '/a.ts': '' }),
      tools: fileTools(),
      systemPrompt: 't',
      maxSteps: 2,
    });
    const events = await collect(agent.run('go'));
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'max_steps' });
  });
});

describe('Token use', () => {
  const big = `${'const value = 1;\n'.repeat(600)}`;

  it('pauses a turn that has used its token budget, and continues from there', async () => {
    const { agent, provider } = setup([call('list_dir', {}), call('list_dir', { path: 'src' }), say('never reached in the first turn'), say('Done.')]);
    agent.maxTurnTokens = 1;
    const events = await collect(agent.run('go'));
    // The first reply is always allowed; the budget is checked before the next one.
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'budget', steps: 1 });
    expect(provider.requests).toHaveLength(1);
    assertValidHistory(agent.messages);
    agent.maxTurnTokens = 0;
    expect((await collect(agent.run('continue'))).at(-1)).toMatchObject({ reason: 'completed' });
  });

  it('counts an estimate when the provider reports no usage', async () => {
    const { agent } = setup([say('Hello there.')]);
    const events = await collect(agent.run('hi'));
    expect(events.some((e) => e.type === 'usage')).toBe(true);
    expect(agent.usage.inputTokens).toBeGreaterThan(0);
    expect(agent.usage.outputTokens).toBeGreaterThan(0);
  });

  it('stops instead of summarizing in circles when the models are too small for the task', async () => {
    // A summary that is itself as big as the limit: nothing more can be dropped.
    // Each sentence its own (the same sentence over and over is stopped as a loop, see router-loop.test.ts).
    const summary = () => ({ role: 'assistant' as const, content: `SUMMARY ${Array.from({ length: 500 }, (_, i) => `${i}: the big file is inspected.`).join(' ')}` });
    const reads = () => calls([1, 2].map((n) => ['read_file', { path: `big${n}.txt` }]));
    const { agent, provider } = setup([reads(), summary, reads(), summary, say('never reached')], {
      maxContextTokens: 4_000,
      files: Object.fromEntries([1, 2].map((n) => [`/big${n}.txt`, `${'x'.repeat(79)}\n`.repeat(400)])),
    });
    const events = await collect(agent.run('inspect big.txt'));
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'error', cause: 'context-full' });
    expect(events.find((e) => e.type === 'error')).toMatchObject({ message: expect.stringContaining('too small for this task') });
    expect(provider.remaining).toBe(1);
  });

  it('stops resending old file bodies long before the context limit', async () => {
    const files = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f${i}.js`, big]));
    const script = [...Object.keys(files).map((path) => call('write_file', { path, content: files[path]! })), say('All written.')];
    const { agent, provider } = setup(script, { files: {} });
    const events = await collect(agent.run('write the files'));
    expect(events.at(-1)).toMatchObject({ reason: 'completed' });
    // Never a summary: the limit (60k by default) was nowhere near.
    expect(events.some((e) => e.type === 'compacted' && e.kind === 'summary')).toBe(false);
    const sizes = provider.requests.map((r) => JSON.stringify(r.messages).length / 3.5);
    expect(Math.max(...sizes)).toBeLessThan(30_000);
    // The latest work is still there in full.
    const last = provider.requests.at(-1)!;
    expect(JSON.stringify(last.messages)).toContain('f11.js');
    expect(JSON.stringify(last.messages.slice(-4))).toContain('const value = 1;');
    assertValidHistory(agent.messages);
  });
});

describe('notes sent while the agent works', () => {
  it('reads a note at its next step, as the person said it, without stopping', async () => {
    let agentRef: Agent | undefined;
    const listDir = call('list_dir', {});
    const { agent, provider } = setup([
      (req) => {
        expect(agentRef!.steer('Use Postgres, not MongoDB')).toBe(true);
        return listDir(req);
      },
      say('Done, with Postgres.'),
    ]);
    agentRef = agent;
    const events = await collect(agent.run('set up the database'));
    const second = provider.requests[1]!.messages;
    expect(second.at(-1)).toMatchObject({ role: 'user', content: 'A note from me while you work, to take into account from now on:\n- Use Postgres, not MongoDB' });
    expect(events.some((e) => e.type === 'notice' && /Your note reached the agent/.test(e.message))).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed' });
  });

  it('reads a note that came during its last step before it may finish', async () => {
    let agentRef: Agent | undefined;
    const finish = say('All done.');
    const { agent, provider } = setup([
      (req) => {
        agentRef!.steer('Also add a README');
        return finish(req);
      },
      say('Added the README too.'),
    ]);
    agentRef = agent;
    await collect(agent.run('make the app'));
    expect(provider.requests).toHaveLength(2);
    expect(provider.requests[1]!.messages.at(-1)).toMatchObject({ role: 'user', content: expect.stringContaining('- Also add a README') });
  });

  it('takes no note when nothing runs, and hands back notes the task never read', async () => {
    const { agent } = setup([say('ok')]);
    expect(agent.steer('hello')).toBe(false);
    expect(agent.unreadSteering()).toEqual([]);
  });
});

describe('a finished app (16 Dec: a chatbot looked over for 2M tokens with nothing changed)', () => {
  const made = {
    name: 'create_project',
    description: 'test',
    parameters: { type: 'object', properties: {} },
    kind: 'write' as const,
    label: () => 'Set up',
    async prepare() {
      return { run: async () => ({ content: 'Ready.', summary: 'set up, builds', finished: true, ran: ['npm test'] }) };
    },
  };
  const start = (script: Step[]) => {
    const provider = new ScriptedProvider(script);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({ '/a.txt': 'a\n' }),
      tools: [...fileTools(), made as never],
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    return { agent, provider };
  };
  const told = (provider: ScriptedProvider) => provider.requests.map((r) => JSON.stringify(r.messages).includes('The app is finished'));

  it('is told to reply after five calls that only look at it', async () => {
    // Different each time: the same call twice is answered as a repeat.
    const looks = Array.from({ length: 5 }, (_, i) => call('glob', { pattern: `*${i}.txt` }));
    const { agent, provider } = start([call('create_project', {}), ...looks, say('It is ready.')]);
    const events = await collect(agent.run('a chatbot with sign-in'));
    expect(told(provider)).toEqual([false, false, false, false, false, false, true]);
    expect(events.some((e) => e.type === 'notice' && /came finished/.test(e.message))).toBe(true);
  });

  it('still counts on Continue, a new run, until something in it changes (16 Dec pet salon: 2.3M tokens after a pause)', async () => {
    const looks = Array.from({ length: 5 }, (_, i) => call('glob', { pattern: `*${i}.txt` }));
    const { agent, provider } = start([call('create_project', {}), say('Set up.'), ...looks, say('It is ready.')]);
    await collect(agent.run('a pet salon desk'));
    await collect(agent.run('Continue'));
    expect(told(provider)).toEqual([false, false, false, false, false, false, false, true]);
    // Forgetting the conversation forgets the finished app too.
    agent.clear();
    expect((agent as unknown as { finishedUnchanged: boolean }).finishedUnchanged).toBe(false);
  });

  it('is ended by FreeAgentCoder when told twice it still only looks (16 Dec: 500K tokens of checks, twice)', async () => {
    const looks = Array.from({ length: 20 }, (_, i) => call('glob', { pattern: `*${i}.txt` }));
    const { agent, provider } = start([call('create_project', {}), ...looks, say('never reached')]);
    const events = await collect(agent.run('a jewellery shop desk'));
    // Told at 5 and 10 calls, ended at 15: the 16th look is never asked for.
    expect(provider.requests.length).toBe(16);
    const done = events.find((e) => e.type === 'done');
    expect(done).toMatchObject({ type: 'done', reason: 'completed' });
    const reply = events.filter((e) => e.type === 'assistant').at(-1);
    expect(reply && reply.type === 'assistant' && reply.message.content).toMatch(/^The app is ready\./);
    expect(events.some((e) => e.type === 'notice' && /ended the task itself/.test(e.message))).toBe(true);
  });

  it('writes that reply from what the kit said it has, for the person', () => {
    const words = 'Ready in the workspace: a finished full-stack shop app (Vite + React) written from tested files; npm test and npm run build already pass. It has a side menu with: Dashboard; Billing.\nScreens: client/src/desk/pages/.\n`npm run dev` here runs both: the API on 4000, the page on 5173.';
    const reply = finishedReplyFrom(words);
    expect(reply).toContain('The app is ready. A finished full-stack shop app (Vite + React), built from tested screens; its tests and build pass. It has a side menu with: Dashboard; Billing.');
    expect(reply).toContain('`npm run dev` here runs both');
    expect(reply).toContain('Nothing was changed in this task.');
  });

  it('is left alone once the model changes something in it', async () => {
    const { agent, provider } = start([call('create_project', {}), call('write_file', { path: 'b.txt', content: 'b' }), ...Array.from({ length: 5 }, (_, i) => call('glob', { pattern: `*${i}.txt` })), say('Done.')]);
    await collect(agent.run('a chatbot with sign-in, and a b.txt'));
    expect(told(provider).some(Boolean)).toBe(false);
  });

  it('counts a look answered without looking as no progress', () => {
    expect(movesOn('check_page', { summary: 'not needed: tested screens' })).toBe(false);
    expect(movesOn('check_page', { summary: 'no errors' })).toBe(true);
  });
});
