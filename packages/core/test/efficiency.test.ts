import { describe, expect, it } from 'vitest';
import { Agent } from '../src/agent/agent';
import { PermissionPolicy } from '../src/agent/permissions';
import { EARLIER_KEEP_CHARS, requestView, SYSTEM_NOTE } from '../src/agent/view';
import { ModelRouter } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import type { Message, ToolCall } from '../src/types';
import { MemoryWorkspace } from '../src/workspace/memory';
import { microCompact } from '../src/agent/context';
import { call, calls, collect, say, ScriptedProvider, type Step } from './helpers';
import { omittedNote } from '../src/util/text';

function setup(script: Step[], files: Record<string, string> = { '/src/app.ts': 'const a = 1;\n' }, extra: { settlePlan?: (open: unknown[]) => boolean } = {}) {
  const provider = new ScriptedProvider(script);
  const agent = new Agent({
    router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
    workspace: new MemoryWorkspace(files),
    tools: fileTools(),
    systemPrompt: 'test',
    permissions: new PermissionPolicy('auto'),
    ...extra,
  });
  return { agent, provider };
}

const sent = (provider: ScriptedProvider, n: number) => JSON.stringify(provider.requests[n]!.messages);
const step0 = (id: string, name: string, args: Record<string, unknown>, content: string): Message[] => [
  { role: 'assistant', content: '', toolCalls: [{ id, name, args }] },
  { role: 'tool', toolCallId: id, name, content },
];

describe('whole calls to copy, once a model copied a trimmed one (tuition release check, 22 Nov)', () => {
  it('keeps the text of the last good edits once an edit came without its text, and only then', () => {
    const edit = (id: string, path: string, text: string): Message[] => step0(id, 'edit_file', { path, old_string: `old ${id} ${'o'.repeat(300)}`, new_string: text }, `Edited ${path}.`);
    const long = 'n'.repeat(400);
    const history: Message[] = [...edit('e1', 'a.js', long), ...edit('e2', 'b.js', long), ...edit('e3', 'c.js', long), ...edit('e4', 'd.js', long)];
    const textOf = (view: Message[], id: string) => view.flatMap((m) => (m.role === 'assistant' ? (m.toolCalls ?? []) : [])).find((c) => c.id === id)!.args.new_string;
    // Before any textless call: old edits are trimmed as usual.
    expect(textOf(requestView(history), 'e1')).toBeUndefined();
    // After one: the last good edits keep their text, the failed one is never an example.
    const after = requestView([...history, ...step0('x', 'edit_file', { path: 'e.js', old_string: 'a' }, 'Give new_string (the replacement), or edits for several changes at once.').map((m) => (m.role === 'tool' ? { ...m, isError: true } : m))]);
    expect(textOf(after, 'e2')).toBe(long);
    expect(textOf(after, 'e3')).toBe(long);
    // Three at most: the oldest stays trimmed.
    expect(textOf(after, 'e1')).toBeUndefined();
  });

  it('keeps one whole write too, after a write came without its content (upgrade release check, 22 Nov)', () => {
    const page = 'export default function Page() {\n  return <main>Hello</main>;\n}\n'.repeat(8);
    const history: Message[] = [
      ...step0('w1', 'write_file', { path: 'src/One.jsx', content: page }, 'Created src/One.jsx.'),
      ...step0('r1', 'read_file', { path: 'src/One.jsx' }, '1\texport default function Page() {'),
      ...step0('r2', 'read_file', { path: 'src/App.jsx' }, '1\timport'),
      ...step0('x', 'write_file', { path: 'src/Two.jsx' }, 'Not done: no text was sent. write_file needs the file\'s whole text in content.').map((m) => (m.role === 'tool' ? { ...m, isError: true } : m)),
    ];
    const write = requestView(history).flatMap((m) => (m.role === 'assistant' ? (m.toolCalls ?? []) : [])).find((c) => c.id === 'w1')!;
    expect(write.args.content).toBe(page);
  });
});

describe('what each request carries', () => {
  it('stops resending the body of an old write, and keeps the latest two whole', () => {
    const body = 'x'.repeat(20_000);
    const write = (id: string, path: string): Message[] => [
      { role: 'assistant', content: '', toolCalls: [{ id, name: 'write_file', args: { path, content: body } }], echo: { provider: 'gemini', model: 'm', data: {} } },
      { role: 'tool', toolCallId: id, name: 'write_file', content: `Created ${path}.` },
    ];
    const view = requestView([...write('a', 'one.html'), ...write('b', 'two.html'), ...write('c', 'three.html')]);
    const args = view.filter((m) => m.role === 'assistant').map((m) => (m as unknown as { toolCalls: { args: { path: string; content: string } }[] }).toolCalls[0]!.args);
    // Taken out of the call, said in its result: a note in its place was copied by models as the text of new edits,
    // five times in one release check (22 Nov).
    expect(args[0]).toEqual({ path: 'one.html' });
    expect((view[1] as { content: string }).content).toBe('[The content (20000 characters) of this call is left out of the history to save space. Read the file for its current text.]\nCreated one.html.');
    expect((view[3] as { content: string }).content).toBe('Created two.html.');
    expect(args[1]!.content).toBe(body);
    expect(args[2]!.content).toBe(body);
    // A signature belongs to the call as it was.
    expect((view[0] as { echo?: unknown }).echo).toBeUndefined();
    expect((view[2] as { echo?: unknown }).echo).toBeDefined();
  });

  it('takes an old body out of the call for good when the history is compacted, and its result says so in every request', () => {
    const body = 'z'.repeat(5_000);
    const messages: Message[] = [];
    for (const id of ['a', 'b', 'c', 'd']) messages.push(...step0(id, 'edit_file', { path: `${id}.ts`, old_string: 'q', new_string: body }, `Edited ${id}.ts.`));
    microCompact(messages, 6);
    const first = (messages[0] as { toolCalls: ToolCall[] }).toolCalls[0]!;
    expect(first.args).toEqual({ path: 'a.ts', old_string: 'q' });
    expect(first.leftOut).toEqual({ new_string: 5_000 });
    const view = requestView(messages);
    expect(JSON.stringify(view)).not.toMatch(/note from FreeAgentCoder/);
    expect((view[1] as { content: string }).content).toBe('[The new_string (5000 characters) of this call is left out of the history to save space. Read the file for its current text.]\nEdited a.ts.');
    // Never sent to a provider as part of the call.
    expect(JSON.stringify((view[0] as { toolCalls: ToolCall[] }).toolCalls[0]!.args)).toBe('{"path":"a.ts","old_string":"q"}');
  });

  it('answers a write copied without its text by saying how to call it, with no second opinion (22 Nov: six in one run)', async () => {
    const { agent } = setup([
      call('write_file', { path: 'src/a.ts' }),
      call('write_file', { path: 'src/b.ts' }),
      call('write_file', { path: 'src/c.ts', content: 'export const c = 1;\n' }),
      say('Done.'),
    ]);
    const events = await collect(agent.run('write them'));
    const results = agent.messages.filter((m) => m.role === 'tool' && m.name === 'write_file').map((m) => m.content);
    expect(results[0]).toMatch(/^Not done: no text was sent\. write_file needs the file's whole text in content\./);
    expect(results[1]).toMatch(/^Not done: no text was sent\./);
    expect(JSON.stringify(events)).not.toContain('second opinion');
    expect(agent.messages.some((m) => m.role === 'user' && m.synthetic && m.content.startsWith('The same error has now happened twice'))).toBe(false);
  });

  it('cuts old command output harder than an old file, and leaves what was sent alone', () => {
    const long = 'y'.repeat(9_000);
    const messages: Message[] = [
      ...step0('a', 'read_file', { path: 'app.ts' }, long),
      ...step0('b', 'run_command', { command: 'npm run build' }, long),
      ...step0('c', 'glob', { pattern: '*' }, 'x'),
      ...step0('d', 'glob', { pattern: '*' }, 'x'),
    ];
    const sizes = requestView(messages).filter((m) => m.role === 'tool').map((m) => m.content.length);
    expect(sizes[0]).toBeGreaterThan(3_900);
    expect(sizes[1]).toBeLessThan(2_200);
    expect((messages[3] as { content: string }).content.length).toBe(9_000);
  });

  const step = (id: string, name: string, args: Record<string, unknown>, content: string): Message[] => [
    { role: 'assistant', content: '', toolCalls: [{ id, name, args }] },
    { role: 'tool', toolCallId: id, name, content },
  ];

  it('cuts long results, more for older steps, and keeps start and end', () => {
    const long = `START${'x'.repeat(20_000)}END`;
    const messages = [...step('a', 'grep', { pattern: 'x' }, long), ...step('b', 'grep', { pattern: 'y' }, long), ...step('c', 'grep', { pattern: 'z' }, long)];
    const view = requestView(messages);
    const sizes = view.filter((m) => m.role === 'tool').map((m) => m.content.length);
    expect(sizes[0]).toBeLessThan(4_200);
    expect(sizes[1]).toBeGreaterThan(7_900);
    expect(sizes[2]).toBeGreaterThan(7_900);
    for (const m of view.filter((x) => x.role === 'tool')) {
      expect(m.content.startsWith('START')).toBe(true);
      expect(m.content.endsWith('END')).toBe(true);
      expect(m.content).toContain('left out to save tokens');
    }
    // The kept conversation is untouched.
    expect(messages[1]!.content).toBe(long);
  });

  it('replaces a read once the file is read again in full or changed', () => {
    const messages = [
      ...step('a', 'read_file', { path: 'src/app.ts' }, 'OLD BODY'),
      ...step('b', 'read_file', { path: 'src/app.ts', offset: 10, limit: 5 }, 'PART'),
      ...step('c', 'read_file', { path: 'src/other.ts' }, 'OTHER BODY'),
    ];
    // A partial read does not stand in for the full one.
    expect(JSON.stringify(requestView(messages))).toContain('OLD BODY');
    // Read again in full: the older read gives way to the newer.
    const again = [...messages, ...step('d', 'read_file', { path: './src/app.ts' }, 'NEW BODY')];
    const reread = JSON.stringify(requestView(again));
    expect(reread).not.toContain('OLD BODY');
    expect(reread).toContain('[Outdated: src/app.ts was read again or changed later');
    expect(reread).toContain('NEW BODY');
    // Edited: the read stays, marked as before the edit, so the next edit needs no new read (15 Nov: 53 reads, 17 edits).
    const edited = [...messages, ...step('d', 'edit_file', { path: './src/app.ts', old_string: 'a', new_string: 'b' }, 'Edited src/app.ts.')];
    const view = JSON.stringify(requestView(edited));
    expect(view).toContain('OLD BODY');
    expect(view).toContain('src/app.ts as read at step 1, before your edits at step 4');
    expect(view).toContain('OTHER BODY');
    // Rewritten whole: the new file stands in for the read.
    const rewritten = [...messages, ...step('d', 'write_file', { path: 'src/app.ts', content: 'x' }, 'Wrote src/app.ts.')];
    expect(JSON.stringify(requestView(rewritten))).toContain('[Outdated: src/app.ts');
  });

  it('keeps the newest read of a file being worked on whole for ten steps, four files at most', () => {
    const body = `START${'x'.repeat(20_000)}END`;
    const messages = [...step('a', 'read_file', { path: 'src/big.ts' }, body)];
    for (let i = 0; i < 6; i++) messages.push(...step(`e${i}`, 'edit_file', { path: 'src/big.ts', old_string: `${i}`, new_string: `${i + 1}` }, 'Edited src/big.ts.'));
    const kept = requestView(messages).find((m) => m.role === 'tool' && m.content.includes('START'))!.content;
    expect(kept.length).toBeGreaterThan(20_000);
    for (let i = 0; i < 6; i++) messages.push(...step(`f${i}`, 'list_dir', { path: '.' }, 'a.ts'));
    // Ten steps on, the task has moved on: one line in its place (28 Nov), not a 4,000-character cut.
    const later = (requestView(messages).find((m) => m.role === 'tool' && (m as { toolCallId: string }).toolCallId === 'a') as { content: string }).content;
    expect(later).toBe('[src/big.ts: read at step 1 (about 1 lines), folded to save tokens since the task moved on. Read it again if you need its text.]');
  });

  it('keeps a short old read as it is, and cuts a read under ten steps old as before', () => {
    const messages = [...step('s', 'read_file', { path: 'src/tiny.ts' }, 'export const a = 1;'), ...step('b', 'read_file', { path: 'src/big.ts' }, 'z'.repeat(9_000))];
    for (let i = 0; i < 6; i++) messages.push(...step(`r${i}`, 'read_file', { path: `src/f${i}.ts` }, `${i}`.repeat(5_000)));
    // big.ts is 7 steps old and pushed out of the six kept: cut, not folded.
    const view = requestView(messages);
    const content = (id: string) => (view.find((m) => m.role === 'tool' && (m as { toolCallId: string }).toolCallId === id) as { content: string }).content;
    expect(content('b').length).toBeLessThan(4_200);
    expect(content('b').startsWith('z')).toBe(true);
    for (let i = 0; i < 6; i++) messages.push(...step(`l${i}`, 'list_dir', { path: '.' }, 'a.ts'));
    const later = requestView(messages);
    expect((later.find((m) => m.role === 'tool' && (m as { toolCallId: string }).toolCallId === 's') as { content: string }).content).toBe('export const a = 1;');
  });

  it('keeps whole reads only while they fit 24K characters together, newest first', () => {
    // 15 Nov: four 640-line pages rode along whole, about 31K tokens a request.
    const page = (tag: string) => `${tag}${'y'.repeat(15_000)}`;
    const messages = [...step('a', 'read_file', { path: 'src/Pricing.tsx' }, page('PRICING')), ...step('b', 'read_file', { path: 'src/Billing.tsx' }, page('BILLING'))];
    for (let i = 0; i < 3; i++) messages.push(...step(`e${i}`, 'edit_file', { path: 'src/Billing.tsx', old_string: `${i}`, new_string: `${i + 1}` }, 'Edited src/Billing.tsx.'));
    const view = requestView(messages);
    const sizeOf = (tag: string) => view.find((m) => m.role === 'tool' && m.content.includes(tag))!.content.length;
    // The newest (Billing) is kept whole; the older one no longer fits beside it and is cut as before.
    expect(sizeOf('BILLING')).toBeGreaterThan(15_000);
    expect(sizeOf('PRICING')).toBeLessThan(4_200);
    // One file bigger than the whole budget is cut as before.
    const huge = [...step('h', 'read_file', { path: 'src/Huge.tsx' }, page('HUGE').repeat(2))];
    for (let i = 0; i < 3; i++) huge.push(...step(`g${i}`, 'list_dir', { path: '.' }, 'a.ts'));
    expect(requestView(huge).find((m) => m.role === 'tool' && m.content.includes('HUGE'))!.content.length).toBeLessThan(4_200);
  });

  it('sends nothing new when there is nothing to trim', () => {
    const messages = step('a', 'read_file', { path: 'a.ts' }, 'short');
    expect(requestView(messages)).toBe(messages);
  });

  it('is what the agent actually sends', async () => {
    const big = `${'line of code\n'.repeat(2_000)}`;
    // Changed between the reads, so the second is a real one (unchanged, it is answered from the first).
    const { agent, provider } = setup(
      [call('read_file', { path: 'big.ts' }), call('edit_file', { path: 'big.ts', start_line: 1, end_line: 1, new_string: 'first line' }), call('read_file', { path: 'big.ts' }), say('Done.')],
      { '/big.ts': big },
    );
    await collect(agent.run('look twice'));
    // The second request carries the first read cut down; the last has it replaced by the newer one.
    expect(sent(provider, 1).length).toBeLessThan(12_000);
    expect(sent(provider, 3)).toContain('[Outdated: big.ts');
    // The kept history still has both reads in full.
    expect(JSON.stringify(agent.messages).length).toBeGreaterThan(sent(provider, 3).length + 5_000);
  });

  it('reads a long file in a first page that starts with its outline', async () => {
    const body = Array.from({ length: 30 }, (_, i) => `export function step${i}() {\n${'  work();\n'.repeat(40)}}\n`).join('');
    const { agent } = setup([call('read_file', { path: 'long.ts' }), say('Done.')], { '/long.ts': body });
    await collect(agent.run('read it'));
    const result = agent.messages.find((m) => m.role === 'tool')!.content;
    expect(result.startsWith('Outline of long.ts')).toBe(true);
    expect(result).toContain('export function step29()');
    expect(result).toContain('Continue with offset=501');
  });
});

describe('stopping a stuck model', () => {
  it('stops after five identical calls in a row', async () => {
    const same = () => call('glob', { pattern: '*.md' });
    const { agent, provider } = setup([same(), same(), same(), same(), same(), say('never')]);
    const events = await collect(agent.run('find docs'));
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'error' });
    expect(events.find((e) => e.type === 'error')).toMatchObject({ message: expect.stringContaining('5 times in a row') });
    expect(provider.remaining).toBe(1);
    // Warned once, at the third.
    expect(sent(provider, 3)).toContain("You've made the same tool call three times");
  });

  it('counts the same arguments written in another order as the same call', async () => {
    const a = () => call('grep', { pattern: 'x', path: 'src' });
    const b = () => call('grep', { path: 'src', pattern: 'x' });
    const { agent } = setup([a(), b(), a(), b(), a(), say('never')]);
    expect((await collect(agent.run('search'))).at(-1)).toMatchObject({ reason: 'error' });
  });

  it('guides after three failed steps and stops after six', async () => {
    const names = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot'];
    const miss = (n: number) => call('read_file', { path: `${names[n - 1]}.ts` });
    const { agent, provider } = setup([miss(1), miss(2), miss(3), miss(4), miss(5), miss(6), say('never')]);
    const events = await collect(agent.run('read them'));
    expect(sent(provider, 3)).toContain('The last 3 steps all failed');
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'error' });
    expect(events.find((e) => e.type === 'error')).toMatchObject({ message: expect.stringContaining('6 steps in a row') });
  });

  it('keeps nudging after progress, instead of running out of nudges early', async () => {
    const { agent, provider } = setup([
      say('Let me read the file:'),
      call('read_file', { path: 'src/app.ts' }),
      say('Now I will edit it:'),
      call('edit_file', { path: 'src/app.ts', old_string: 'const a = 1;', new_string: 'const a = 2;' }),
      say('Next I will check it:'),
      say('Done.'),
    ]);
    const events = await collect(agent.run('change a'));
    expect(events.at(-1)).toMatchObject({ reason: 'completed' });
    expect(provider.remaining).toBe(0);
  });
});

describe('finishing the plan', () => {
  it('sends the agent back once when it stops with open plan items', async () => {
    const { agent, provider } = setup([
      call('todo_write', { todos: [{ content: 'Write the page', status: 'completed' }, { content: 'Check on mobile', status: 'pending' }] }),
      say('All done.'),
      say('Checked on mobile too. Done.'),
    ]);
    const events = await collect(agent.run('build it'));
    const plan = provider.requests[2]!.messages.at(-1)!.content;
    expect(plan).toContain('Your plan still has 1 open item: "Check on mobile"');
    expect(events.at(-1)).toMatchObject({ reason: 'completed' });
    expect(provider.remaining).toBe(0);
  });
});

describe('a plan the work shows is done', () => {
  it('is ticked without another model call when the editor says the work shows it done', async () => {
    const { agent, provider } = setup(
      [
        call('todo_write', { todos: [{ content: 'Fix the bug', status: 'in_progress' }, { content: 'Run the tests', status: 'pending' }] }),
        say('Fixed, and the tests pass.'),
      ],
      undefined,
      { settlePlan: () => true },
    );
    const events = await collect(agent.run('fix it'));
    expect(provider.requests).toHaveLength(2);
    expect(events.filter((e) => e.type === 'todos').at(-1)).toMatchObject({ todos: [{ status: 'completed' }, { status: 'completed' }] });
    expect(events.at(-1)).toMatchObject({ reason: 'completed' });
  });

  it('still asks the model when the work does not show it', async () => {
    const { agent, provider } = setup(
      [
        call('todo_write', { todos: [{ content: 'Write the page', status: 'completed' }, { content: 'Check on mobile', status: 'pending' }] }),
        say('All done.'),
        say('Checked on mobile too. Done.'),
      ],
      undefined,
      { settlePlan: () => false },
    );
    await collect(agent.run('build it'));
    expect(provider.requests[2]!.messages.at(-1)!.content).toContain('Your plan still has 1 open item');
  });
});

describe('thinking effort where it pays (22 Nov: a hard task thought hard on all of its 135 steps)', () => {
  it('thinks hard on the plan and after a failure, at medium on routine steps', async () => {
    const { agent, provider } = setup([call('read_file', { path: 'src/app.ts' }), call('read_file', { path: 'src/missing.ts' }), say('Done.')]);
    await collect(agent.run('fix it', { effort: 'high' }));
    expect(provider.requests.map((r) => r.effort)).toEqual(['high', 'medium', 'high']);
  });
});

describe('a plan step that goes on and on', () => {
  it('is told once to close it out at 30 steps (22 Nov: 200 steps on "verify all features", restyling the page)', async () => {
    const files = Object.fromEntries(Array.from({ length: 34 }, (_, i) => [`/src/part${i}.ts`, `export const part${i} = ${i};\n`]));
    const { agent, provider } = setup(
      [
        call('todo_write', { todos: [{ content: 'Verify all features in the browser', status: 'in_progress' }] }),
        ...Array.from({ length: 34 }, (_, i) => call('read_file', { path: `src/part${i}.ts` })),
        say('Done.'),
      ],
      files,
    );
    const events = await collect(agent.run('check it'));
    const told = provider.requests.flatMap((r) => r.messages).filter((m) => m.role === 'user' && m.content.includes('Plan check: "Verify all features in the browser" has taken 30 steps.'));
    expect(told.length).toBeGreaterThan(0);
    // Said once: the last request carries it one time.
    expect(JSON.stringify(provider.requests.at(-1)!.messages).split('Plan check:').length - 1).toBe(1);
    expect(events.filter((e) => e.type === 'notice' && e.message.startsWith('One step of the plan had taken 30 steps'))).toHaveLength(1);
  });
});

describe('the plan reminder', () => {
  it('asks for finished steps to be marked when the plan has not moved since the last reminder', async () => {
    // A full-stack task built five screens under "7/13; in progress: Develop the Dashboard" and never marked one.
    const files = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`/src/part${i}.ts`, `export const part${i} = ${i};\n`]));
    const { agent, provider } = setup(
      [
        call('todo_write', { todos: [{ content: 'Build the dashboard', status: 'in_progress' }, { content: 'Build the login page', status: 'pending' }] }),
        ...Array.from({ length: 17 }, (_, i) => call('read_file', { path: `src/part${i}.ts` })),
        say('Stopping here.'),
        say('Stopping here.'),
        say('Stopping here.'),
      ],
      files,
    );
    await collect(agent.run('build it'));
    const reminders = provider.requests.flatMap((r) => r.messages).filter((m) => m.role === 'user' && m.content.startsWith('[Plan: '));
    const unique = [...new Set(reminders.map((m) => m.content))];
    expect(unique[0]).toBe('[Plan: 0/2 done; in progress: "Build the dashboard"]');
    expect(unique.some((text) => text.includes('It has not changed for a while: mark the steps that are done with todo_write now'))).toBe(true);
  });

  it('asks up to three times a turn, to mark steps alongside the next tool call (21 Nov: 42 steps under "0 of 5 done")', async () => {
    const files = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`/src/part${i}.ts`, `export const part${i} = ${i};\n`]));
    const { agent, provider } = setup(
      [
        call('todo_write', { todos: [{ content: 'Build the tracker', status: 'in_progress' }, { content: 'Add streaks', status: 'pending' }, { content: 'Check it', status: 'pending' }] }),
        ...Array.from({ length: 45 }, (_, i) => call('read_file', { path: `src/part${i}.ts` })),
        say('Stopping here.'),
        say('Stopping here.'),
        say('Stopping here.'),
      ],
      files,
    );
    await collect(agent.run('build it'));
    // Each request carries the history (older reminders shortened), so count them in each request.
    const counts = provider.requests.map((r) => r.messages.filter((m) => m.role === 'user' && m.content.includes('It has not changed for a while')).length);
    expect(Math.max(...counts)).toBe(3);
    // The request right after the first reminder carries it in full.
    const first = provider.requests[counts.indexOf(1)]!.messages.filter((m) => m.role === 'user' && m.content.includes('It has not changed for a while'));
    expect(first.at(-1)!.content).toContain('in the same reply as your next tool call, so it costs no extra step');
  });
});

describe('the token estimate', () => {
  it('learns from what the provider reports', async () => {
    const provider = new ScriptedProvider([]);
    let n = 0;
    provider.stream = async function* (req) {
      n++;
      const size = JSON.stringify(req.messages).length + req.system.length;
      // The real tokenizer counts far more than characters over 3.5 suggests.
      yield { type: 'usage', usage: { inputTokens: Math.round((size / 3.5) * 2) + 2_000, outputTokens: 5 } };
      yield { type: 'done', message: n < 3 ? { role: 'assistant', content: '', toolCalls: [{ id: `c${n}`, name: 'glob', args: { pattern: `*${n}` } }] } : { role: 'assistant', content: 'ok' }, stopReason: n < 3 ? 'tool_use' : 'stop' };
    };
    const agent = new Agent({ router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]), workspace: new MemoryWorkspace({ '/a.ts': 'x' }), tools: fileTools(), systemPrompt: 'x'.repeat(4_000), permissions: new PermissionPolicy('auto') });
    const before = agent.contextTokens();
    await collect(agent.run('go'));
    expect(agent.contextTokens()).toBeGreaterThan(before * 1.2);
  });
});

describe('edits that are nearly right', () => {
  const run = async (file: string, old_string: string, new_string: string) => {
    const { agent } = setup([call('read_file', { path: 'a.py' }), call('edit_file', { path: 'a.py', old_string, new_string }), say('Done.')], { '/a.py': file });
    const events = await collect(agent.run('edit'));
    const end = events.filter((e) => e.type === 'tool_end').at(-1) as { result: { content: string; isError?: boolean } };
    return { result: end.result, file: await (agent.workspace as MemoryWorkspace).readFile('/a.py') };
  };

  it('applies an edit whose only difference is trailing spaces', async () => {
    const { result, file } = await run('x = 1   \ny = 2\n', 'x = 1\ny = 2', 'x = 10\ny = 2');
    expect(result.isError).toBeFalsy();
    expect(result.content).toContain('evening out trailing spaces');
    expect(file).toBe('x = 10\ny = 2\n');
  });

  it('applies an edit written with straight quotes over curly ones', async () => {
    const { result, file } = await run('msg = “hello” – world\n', 'msg = "hello" - world', 'msg = "hi"');
    expect(result.isError).toBeFalsy();
    expect(file).toBe('msg = "hi"\n');
  });

  it('shifts the replacement when every line is indented by the same amount', async () => {
    const source = 'def f():\n    if a:\n        return 1\n    return 2\n';
    const { result, file } = await run(source, 'if a:\n    return 1', 'if a:\n    return 3\nelse:\n    return 4');
    expect(result.content).toContain('evening out indentation');
    expect(file).toBe('def f():\n    if a:\n        return 3\n    else:\n        return 4\n    return 2\n');
  });

  it('refuses when the indentation differs unevenly, or more than one place fits', async () => {
    const uneven = await run('def f():\n    a = 1\n      b = 2\n', 'a = 1\nb = 2', 'a = 3');
    expect(uneven.result.isError).toBe(true);
    const twice = await run('a = 1  \nb\na = 1 \n', 'a = 1', 'a = 2');
    expect(twice.result.isError).toBe(true);
    expect(twice.file).toBe('a = 1  \nb\na = 1 \n');
  });
});

describe('after an edit', () => {
  it("adds the host's note to a successful edit, and not to a failed one", async () => {
    const provider = new ScriptedProvider([
      call('read_file', { path: 'a.ts' }),
      call('edit_file', { path: 'a.ts', old_string: 'missing', new_string: 'x' }),
      call('edit_file', { path: 'a.ts', old_string: 'one', new_string: 'two' }),
      say('Done.'),
    ]);
    const asked: string[][] = [];
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({ '/a.ts': 'const one = 1;\n' }),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
      afterEdit: async (paths) => {
        asked.push(paths);
        return 'The editor reports 1 new error.';
      },
    });
    await collect(agent.run('rename'));
    const results = agent.messages.filter((m) => m.role === 'tool').map((m) => m.content);
    expect(results[1]).not.toContain('The editor reports');
    expect(results[2]).toContain('The editor reports 1 new error.');
    expect(asked).toEqual([['/a.ts']]);
  });
});

describe('files the user mentioned', () => {
  it('can be edited without reading them first', async () => {
    const { agent } = setup([call('edit_file', { path: 'src/app.ts', old_string: 'a = 1', new_string: 'a = 2' }), say('Done.')]);
    await collect(agent.run('change a in @src/app.ts', { knownFiles: ['src/app.ts'] }));
    expect(agent.messages.find((m) => m.role === 'tool')!.content).toContain('Edited');
  });
});

describe("the agent's own notes", () => {
  const step = (id: string): Message[] => [
    { role: 'assistant', content: '', toolCalls: [{ id, name: 'list_dir', args: {} }] },
    { role: 'tool', toolCallId: id, name: 'list_dir', content: 'src/' },
  ];
  const GATE = `Not done yet: these required quality gates have not passed.\n${'- Production build: not run. Run `npm run build` in the project folder and fix what it reports.\n'.repeat(4)}`;

  it('ride along as one line once they are a few steps old, not resent whole with every request', () => {
    const messages: Message[] = [
      { role: 'user', content: 'build the app' },
      ...step('a'),
      { role: 'user', content: GATE, synthetic: true },
      ...step('b'),
      ...step('c'),
      ...step('d'),
      ...step('e'),
    ];
    const view = requestView(messages);
    expect(view[3]).toMatchObject({ role: 'user', content: '[An earlier note to the agent: Not done yet: these required quality gates have not passed.]' });
    // The person's words, and the stored history, are left as they were.
    expect(view[0]).toEqual(messages[0]);
    expect((messages[3] as { content: string }).content).toBe(GATE);
  });

  it('stay whole while they are fresh, and so do short ones and folded history', () => {
    const folded = `[Earlier in this chat, folded to save tokens.\n${'x'.repeat(400)}`;
    const messages: Message[] = [
      { role: 'user', content: folded, synthetic: true },
      { role: 'user', content: 'Keep going.', synthetic: true },
      ...step('a'),
      { role: 'user', content: GATE, synthetic: true },
      ...step('b'),
    ];
    const view = requestView(messages);
    expect(view[0]).toEqual(messages[0]);
    // Whole, and labelled as the agent's note.
    expect(view[1]).toEqual({ ...messages[1], content: `${SYSTEM_NOTE}Keep going.` });
    expect(view[4]).toEqual({ ...messages[4], content: `${SYSTEM_NOTE}${GATE}` });
  });

  it('say they come from FreeAgentCoder, so a model never answers one as if the person had said it', () => {
    const messages: Message[] = [{ role: 'user', content: 'build the app' }, ...step('a'), { role: 'user', content: 'You have read a lot and changed nothing yet.', synthetic: true }];
    const view = requestView(messages);
    expect(view[0]).toEqual(messages[0]);
    expect((view[3] as { content: string }).content).toBe(`${SYSTEM_NOTE}You have read a lot and changed nothing yet.`);
    // The stored history keeps the note as it was; the label is added the same way every time, for the cache.
    expect((messages[3] as { content: string }).content).toBe('You have read a lot and changed nothing yet.');
    expect(requestView(messages)).toEqual(view);
  });
});

describe('a follow-up request', () => {
  const step = (id: string, size: number, error = false): Message[] => [
    { role: 'assistant', content: '', toolCalls: [{ id, name: 'run_command', args: { command: `npm test ${id}` } }] },
    { role: 'tool', toolCallId: id, name: 'run_command', content: `${error ? 'Error: build failed in step ' : 'ok '}${id}\n${'x'.repeat(size)}`, ...(error ? { isError: true } : {}) },
  ];

  it("keeps only the newest 40K characters of the previous turn's output, and the same on every step of the turn", () => {
    const earlier: Message[] = [{ role: 'user', content: 'build the app' }];
    for (let i = 0; i < 30; i++) earlier.push(...step(`a${i}`, 1_900, i === 3));
    const messages: Message[] = [...earlier, { role: 'assistant', content: 'Built it.' }, { role: 'user', content: 'now add a budget page' }, ...step('b0', 100)];
    const view = requestView(messages);
    const earlierTools = view.slice(0, earlier.length).filter((m) => m.role === 'tool').map((m) => m.content);
    const kept = earlierTools.filter((c) => !c.startsWith('[Earlier'));
    expect(kept.join('').length).toBeLessThanOrEqual(EARLIER_KEEP_CHARS);
    expect(earlierTools[29]).toContain('ok a29');
    expect(earlierTools[0]).toContain('[Earlier run_command result left out to save tokens');
    // An error keeps its first line.
    expect(earlierTools[3]).toContain('it began: Error: build failed in step a3');
    // The next step of the same turn sends the earlier part byte for byte the same: cacheable.
    const next = requestView([...messages, ...step('b1', 100)]);
    expect(JSON.stringify(next.slice(0, earlier.length))).toBe(JSON.stringify(view.slice(0, earlier.length)));
  });

  it('leaves a first turn alone', () => {
    const only: Message[] = [{ role: 'user', content: 'build it' }, ...step('a0', 1_900), ...step('a1', 1_900)];
    expect(requestView(only).filter((m) => m.role === 'tool').every((m) => !m.content.startsWith('[Earlier'))).toBe(true);
  });
});

describe('reading a file again that is still in full above (21 Nov: one route file read 16 times)', () => {
  it('answers from the read in view while nothing changed, and reads again after an edit', async () => {
    const { agent, provider } = setup([
      call('read_file', { path: 'src/app.ts' }),
      call('read_file', { path: 'src/app.ts' }),
      call('edit_file', { path: 'src/app.ts', old_string: 'const a = 1;', new_string: 'const a = 2;' }),
      call('read_file', { path: 'src/app.ts' }),
      say('Done.'),
    ]);
    await collect(agent.run('look at it'));
    const reads = (i: number) => provider.requests[i]!.messages.filter((m) => m.role === 'tool' && m.name === 'read_file').map((m) => m.content);
    // The request after the second read: it was answered from the first.
    expect(reads(2)[1]).toMatch(/^Not read again: src\/app\.ts has not changed since you read it 1 step ago/);
    // After the edit, a read is a real read.
    expect(reads(4).at(-1)).toContain('const a = 2;');
  });
});

describe("an app's design reference after the project is under way (research, 22 Nov)", () => {
  const steps = (n: number): Message[] =>
    Array.from({ length: n }, (_, i) => [
      { role: 'assistant', content: '', toolCalls: [{ id: `s${i}`, name: 'list_dir', args: { path: '.' } }] } as Message,
      { role: 'tool', toolCallId: `s${i}`, name: 'list_dir', content: 'src/' } as Message,
    ]).flat();
  const app = 'Build the salon app.\n\n<reference source="FreeAgentCoder">\nStart with create_project. The design direction for this project: Soft SaaS. Pass direction "soft-saas" to create_project: it composes the app.\n' + 'x'.repeat(3000) + '\n</reference>\n\nPlaybook rules.';
  const site = 'Build the bakery site.\n\n<reference source="FreeAgentCoder">\nThe design direction for this project: Warm catalog. Follow it exactly.\n' + 'y'.repeat(3000) + '\n</reference>';

  it('rides folded after 12 steps, and whole before', () => {
    const early = requestView([{ role: 'user', content: app }, ...steps(5)]);
    expect(early[0]!.content).toBe(app);
    const late = requestView([{ role: 'user', content: app }, ...steps(13)]);
    expect(late[0]!.content).toContain('[The design reference from the start of this task, folded to save tokens');
    expect(late[0]!.content).toContain('Build the salon app.');
    expect(late[0]!.content).toContain('Playbook rules.');
    expect(late[0]!.content.length).toBeLessThan(app.length - 2500);
  });

  it("keeps a website's direction whole: it is followed by hand", () => {
    expect(requestView([{ role: 'user', content: site }, ...steps(13)])[0]!.content).toBe(site);
  });
});

describe("the history's note sent back as an argument (22 Nov: refused three times in one run)", () => {
  it('is replaced by the text it stood for, from the earlier call of the same length', async () => {
    const long = `export const rows = [\n${Array.from({ length: 20 }, (_, i) => `  { id: ${i}, name: 'Row ${i}' },`).join('\n')}\n];\n`;
    const { agent } = setup([
      call('write_file', { path: 'src/rows.ts', content: long }),
      call('list_dir', { path: '.' }),
      call('list_dir', { path: 'src' }),
      call('write_file', { path: 'src/rows-copy.ts', content: omittedNote(long.length) }),
      say('Done.'),
    ]);
    await collect(agent.run('make the rows'));
    const results = agent.messages.filter((m) => m.role === 'tool' && m.name === 'write_file').map((m) => m.content);
    expect(results[1]).not.toContain('Not done');
    expect(results[1]).toMatch(/Created src\/rows-copy\.ts|Wrote src\/rows-copy\.ts|src\/rows-copy\.ts/);
  });

  it('is restored even after compaction rewrote the earlier call in place (22 Nov: a 7,496-character file sent back as the note)', async () => {
    const long = ['export const rows = [', ...Array.from({ length: 20 }, (_, i) => `  { id: ${i}, name: 'Row ${i}' },`), '];', ''].join('\n');
    const { agent } = setup([
      call('write_file', { path: 'src/rows.ts', content: long }),
      call('list_dir', { path: '.' }),
      call('write_file', { path: 'src/rows-copy.ts', content: omittedNote(long.length) }),
      say('Done.'),
    ]);
    // What microCompact does to an old call when the context grows.
    const run = agent.run('make the rows');
    for await (const event of run) {
      if (event.type === 'tool_end' && event.call.name === 'list_dir') {
        for (const m of agent.messages) for (const c of m.role === 'assistant' ? (m.toolCalls ?? []) : []) if (typeof c.args.content === 'string' && c.args.content.length > 160) c.args.content = omittedNote(c.args.content.length);
      }
    }
    const results = agent.messages.filter((m) => m.role === 'tool' && m.name === 'write_file').map((m) => m.content);
    expect(results[1]).not.toContain('Not done');
  });
});

describe('a range of a file whose whole read is above (22 Nov: 23 window reads of one form)', () => {
  it('is answered from that read while the file has not changed', async () => {
    const { agent, provider: p } = setup([call('read_file', { path: 'src/app.ts' }), call('read_file', { path: 'src/app.ts', offset: 1, limit: 1 }), say('Done.')]);
    await collect(agent.run('look'));
    const second = p.requests[2]!.messages.filter((m) => m.role === 'tool' && m.name === 'read_file').at(-1)!.content;
    expect(second).toMatch(/^Not read again: src\/app\.ts has not changed since you read it 1 step ago, and that read is still in full above, every line numbered/);
  });

  it('says what to do next when it is asked for again after being told (22 Nov: router.tsx six times running)', async () => {
    const { agent, provider: p } = setup([call('read_file', { path: 'src/app.ts' }), call('read_file', { path: 'src/app.ts' }), call('read_file', { path: './src/app.ts' }), say('Done.')]);
    await collect(agent.run('look'));
    const answers = p.requests[3]!.messages.filter((m) => m.role === 'tool' && m.name === 'read_file').map((m) => m.content);
    // The real read stays in view: the answers that point to it are not newer reads of the file.
    expect(answers[0]).toContain('const a = 1;');
    expect(answers[0]).not.toContain('Outdated');
    expect(answers[1]).toContain('Use it: the lines you asked for are there.');
    expect(answers[2]).toContain('This is the 2nd time you have asked for it since; reading it again cannot show you more. Move on: make the change');
  });
});
