import { describe, expect, it } from 'vitest';
import { Agent, errorSignature } from '../src/agent/agent';
import { PermissionPolicy } from '../src/agent/permissions';
import { ModelRouter, type RouterEntry } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import { MemoryWorkspace } from '../src/workspace/memory';
import { call, collect, say, ScriptedProvider } from './helpers';

const TRACE = (line: number, value: string) => `Traceback (most recent call last):
  File "c:\\Users\\me\\Desktop\\py\\build_nepal_floods_pptx.py", line ${line}, in <module>
    fig_overview()
ValueError: (${value}) is not a valid value for color: supported inputs are (r, g, b)
exit 1`;

describe('errorSignature', () => {
  it('recognises the same exception with different lines, values and paths', () => {
    expect(errorSignature('run_command', TRACE(72, '27, 42, 51'))).toBe(errorSignature('run_command', TRACE(91, '192, 57, 43')));
    expect(errorSignature('run_command', TRACE(72, '1, 2, 3'))).toContain('ValueError');
  });

  it('tells different errors apart', () => {
    expect(errorSignature('run_command', TRACE(1, '1, 2, 3'))).not.toBe(errorSignature('run_command', "NameError: name 'cats' is not defined"));
  });

  it('reads a failed build by its compiler error, not by the npm script line every build starts with', () => {
    // A real task: four different TypeScript errors in a row, each called "the same error" because of "> app@0.0.0 build".
    const build = (error: string) => `Exit code: 2\n> portfolio-website@0.0.0 build\n> tsc -b && vite build\n\n${error}`;
    const unused = build("src/components/ui/Button.tsx(1,37): error TS6133: 'HTMLAttributes' is declared but its value is never read.");
    const ref = build("src/components/ui/Button.tsx(69,9): error TS2322: Type 'ForwardedRef<HTMLElement>' is not assignable to type 'Ref<HTMLAnchorElement>'.");
    expect(errorSignature('run_command', unused)).toContain('TS6133');
    expect(errorSignature('run_command', unused)).not.toBe(errorSignature('run_command', ref));
    // The same mistake in another place and line is still the same mistake.
    expect(errorSignature('run_command', unused)).toBe(
      errorSignature('run_command', build("src/components/ui/Input.tsx(3,10): error TS6133: 'useRef' is declared but its value is never read.")),
    );
  });

  it('reads a failed edit by the tool’s own words, not by a line of the file it quotes', () => {
    // Eight different failed edits were "the same error" because each quoted a line holding "error:".
    const failed = (line: string) =>
      `old_string was not found in server/src/controllers/auth.ts. Its first line matches line ${line}, but the lines after it differ. The file has:\n${line}\t    return res.status(400).json({ error: 'Invalid input' });`;
    expect(errorSignature('edit_file', failed('12'))).toBe(errorSignature('edit_file', failed('40')));
    expect(errorSignature('edit_file', failed('12'))).toContain('old_string was not found');
    expect(errorSignature('edit_file', failed('12'))).not.toBe(errorSignature('edit_file', 'server/src/app.ts already exists and you had not read it, so nothing was changed.'));
  });

  it('reads a page check by its first finding, not its headline', () => {
    const page = (finding: string) => `Loaded http://localhost:5173/ in a browser: 2 errors.\n- ${finding}`;
    expect(errorSignature('check_page', page('Uncaught ReferenceError: observer is not defined (main.tsx:12)'))).not.toBe(
      errorSignature('check_page', page('Spacing classes do nothing: 40 of 52 uses (p-6, mb-4) compute to 0')),
    );
  });

  it('reads a page check by what its script hit, not the notes every report shares', () => {
    // As the user's PackLight chat had it (older reports put the notes first): five different failures, stopped as one.
    const report = (threw: string) =>
      `Loaded http://localhost:5174/login in a browser: no errors.\nQuality (fix when it is your page):\n- No meta description (the text search results show under the title).\n- No h1: the page has no main heading for readers and search engines.\nYour script threw: ${threw}\nTitle: client · 68 elements in the body.`;
    const seen = new Set(
      [
        'page.waitForSelector is not a function',
        '"Dashboard" never appeared. The page shows: packlight create your account',
        'No field "Email Address". Fields on the page: none.',
        'Nothing to click called "Create New Trip". Buttons and links on the page: My Trips, New Trip, Sign Out, New Trip.',
        '"My Test Trip" never appeared. The page shows: packlight luggage & packing assistant my trips new trip',
      ].map((threw) => errorSignature('check_page', report(threw))),
    );
    expect(seen.size).toBe(5);
    expect(errorSignature('check_page', report('page.waitForURL is not a function'))).toBe(errorSignature('check_page', report('page.waitForURL is not a function')));
    expect(errorSignature('check_page', 'Loaded x in a browser: no errors.\nQuality (fix when it is your page):\n- No page title.')).toBe('check_page: - No page title.');
  });
});

describe('a repeated error', () => {
  it('is diagnosed on a strong model, not the fallback', async () => {
    const steps = [
      call('read_file', { path: 'src/missing.ts' }),
      call('read_file', { path: 'src/app.ts' }),
      call('read_file', { path: 'src/missing.ts' }),
      say('Found it.'),
    ];
    const strong = new ScriptedProvider(steps, 'strong');
    const weak = new ScriptedProvider([say('weak model answered')], 'weak');
    const entries: RouterEntry[] = [
      { provider: weak, model: 'free-router', contextWindow: 200_000, fallback: true },
      { provider: strong, model: 'good', contextWindow: 200_000 },
    ];
    const agent = new Agent({
      router: new ModelRouter(entries),
      workspace: new MemoryWorkspace({ '/src/app.ts': 'const a = 1;\n' }),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    const events = await collect(agent.run('fix it'));
    expect(weak.requests).toHaveLength(0);
    expect(strong.requests.at(-1)?.strong).toBe(true);
    expect(events.some((e) => e.type === 'notice' && /same error came back/.test(e.message))).toBe(true);
    expect(agent.messages.some((m) => m.role === 'user' && m.synthetic && m.content.startsWith('The same error has now happened twice'))).toBe(true);
  });
});

describe('a hard task', () => {
  it('runs every step on a strong model, the fallback only when nothing else can answer', async () => {
    const strong = new ScriptedProvider([call('read_file', { path: 'src/app.ts' }), say('Done.')], 'strong');
    const weak = new ScriptedProvider([say('weak model answered')], 'weak');
    const entries: RouterEntry[] = [
      // Listed first, as an ordinary step would try it first when it is the one free.
      { provider: weak, model: 'cohere', contextWindow: 200_000, fallback: true },
      { provider: strong, model: 'good', contextWindow: 200_000 },
    ];
    const agent = new Agent({
      router: new ModelRouter(entries),
      workspace: new MemoryWorkspace({ '/src/app.ts': 'const a = 1;\n' }),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    await collect(agent.run('add sign-in', { strong: true }));
    expect(weak.requests).toHaveLength(0);
    expect(strong.requests.map((r) => r.strong)).toEqual([true, true]);
  });
});

describe('the task token limit', () => {
  function agentWith(script: ReturnType<typeof call>[]) {
    const agent = new Agent({
      router: new ModelRouter([{ provider: new ScriptedProvider(script), model: 'm', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({ '/src/app.ts': 'const a = 1;\n' }),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
      maxTurnTokens: 1,
    });
    return agent;
  }

  it('lets a task that is still changing files run on by itself, one limit at a time, up to four limits (the owner, 28 Nov)', async () => {
    const agent = agentWith(
      Array.from({ length: 8 }, (_, i) => call('write_file', { path: `src/f${i}.ts`, content: `export const f${i} = ${i};\n` })).concat([say('Done.')]),
    );
    const events = await collect(agent.run('change a'));
    const notices = events.filter((e) => e.type === 'notice' && /making progress/.test(e.message));
    // Three more limits after the first, then a pause at the ceiling.
    expect(notices).toHaveLength(3);
    expect(notices[0]!.type === 'notice' && notices[0]!.message).toMatch(/carries on by itself/);
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'budget', cause: 'ceiling' });
  });

  it('finishes without pausing when the task ends inside the stretch', async () => {
    const agent = agentWith([
      call('write_file', { path: 'src/one.ts', content: 'export const one = 1;\n' }),
      call('write_file', { path: 'src/two.ts', content: 'export const two = 2;\n' }),
      say('Done.'),
    ]);
    const events = await collect(agent.run('change a'));
    expect(events.some((e) => e.type === 'notice' && /making progress/.test(e.message))).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed' });
  });

  it('pauses a task that is only reading', async () => {
    const agent = agentWith([call('read_file', { path: 'src/app.ts' }), call('read_file', { path: 'src/app.ts' }), say('Done.')]);
    const events = await collect(agent.run('look'));
    expect(events.some((e) => e.type === 'notice' && /still making progress/.test(e.message))).toBe(false);
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'budget', steps: 1, cause: 'no-progress' });
  });
});

describe('a turn with no tools', () => {
  it('answers in one step and is never nudged to call a tool', async () => {
    const provider = new ScriptedProvider([say("Let me explain: a closure is a function that remembers the variables around it."), say('never')]);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'm', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({}),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    const events = await collect(agent.run('what is a closure?', { tools: [] }));
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed', steps: 1 });
    expect(provider.requests[0]!.tools).toEqual([]);
  });
});

describe('the time check', () => {
  const run = (timeCheckAt?: number) => {
    const provider = new ScriptedProvider([
      call('read_file', { path: 'src/app.ts' }),
      call('write_file', { path: 'src/two.ts', content: 'export const two = 2;\n' }),
      say('Done: two.ts is written; nothing is left.'),
    ]);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'm', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({ '/src/app.ts': 'const a = 1;\n' }),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    return { agent, events: collect(agent.run('add two', { timeCheckAt })) };
  };

  it('tells a task past its estimate once to finish what works and say what is left, without stopping it', async () => {
    const { agent, events } = run(Date.now() - 1);
    const seen = await events;
    const checks = agent.messages.filter((m) => m.role === 'user' && m.synthetic && m.content.startsWith('Time check:'));
    expect(checks).toHaveLength(1);
    expect(seen.filter((e) => e.type === 'notice' && /past its time estimate/.test(e.message))).toHaveLength(1);
    expect(seen.at(-1)).toMatchObject({ type: 'done', reason: 'completed' });
  });

  it('says nothing to a task inside its estimate', async () => {
    const { agent, events } = run(Date.now() + 60_000);
    await events;
    expect(agent.messages.some((m) => m.role === 'user' && m.synthetic && m.content.startsWith('Time check:'))).toBe(false);
  });
});

describe('a second opinion on a repeated error', () => {
  it('comes from another provider with fresh context, and the working model carries on', async () => {
    const steps = [
      call('read_file', { path: 'src/missing.ts' }),
      call('read_file', { path: 'src/app.ts' }),
      call('read_file', { path: 'src/missing.ts' }),
      say('Found it.'),
    ];
    const working = new ScriptedProvider(steps, 'working');
    const other = new ScriptedProvider([say('1. The file is src/app.ts, not src/missing.ts.\n2. Read src/app.ts.\n3. Do not read src/missing.ts again.')], 'other');
    const agent = new Agent({
      router: new ModelRouter([
        { provider: working, model: 'a', contextWindow: 200_000 },
        { provider: other, model: 'b', contextWindow: 200_000 },
      ]),
      workspace: new MemoryWorkspace({ '/src/app.ts': 'const a = 1;\n' }),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    const events = await collect(agent.run('fix it'));
    // One small request to the other model: no tools, no history, just the brief.
    expect(other.requests).toHaveLength(1);
    expect(other.requests[0]!.tools).toEqual([]);
    expect(other.requests[0]!.messages[0]!.content).toContain('src/missing.ts');
    // The working model did every step, and was never pushed onto the strongest-model path.
    expect(working.requests.every((r) => !r.strong)).toBe(true);
    expect(events.some((e) => e.type === 'notice' && /second opinion/.test(e.message))).toBe(true);
    expect(agent.messages.some((m) => m.role === 'user' && m.synthetic && m.content.includes('Do not read src/missing.ts again.'))).toBe(true);
    expect(events.at(-1)).toMatchObject({ reason: 'completed' });
  });

  it('is not asked for two failed edits to one file: the way of editing changes instead (21 Nov: 24 of 45 edits failed)', async () => {
    const working = new ScriptedProvider(
      [
        call('read_file', { path: 'src/app.ts' }),
        call('edit_file', { path: 'src/app.ts', old_string: 'const nope = 1;', new_string: 'const a = 2;' }),
        call('edit_file', { path: 'src/app.ts', old_string: 'const nope = 1;', new_string: 'const a = 3;' }),
        say('Done.'),
      ],
      'working',
    );
    const other = new ScriptedProvider([say('should not be asked')], 'other');
    const agent = new Agent({
      router: new ModelRouter([
        { provider: working, model: 'a', contextWindow: 200_000 },
        { provider: other, model: 'b', contextWindow: 200_000 },
      ]),
      workspace: new MemoryWorkspace({ '/src/app.ts': 'const a = 1;\n' }),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    const events = await collect(agent.run('change it'));
    expect(other.requests).toHaveLength(0);
    expect(events.some((e) => e.type === 'notice' && e.message === 'Two edits to src/app.ts did not go in, so it writes the file again whole instead.')).toBe(true);
    expect(agent.messages.some((m) => m.role === 'user' && m.synthetic && m.content.startsWith('Two edits to src/app.ts failed the same way. Stop editing it in pieces'))).toBe(true);
  });
});
