import { describe, expect, it } from 'vitest';
import { Agent, failedEdits } from '../src/agent/agent';
import { PermissionPolicy } from '../src/agent/permissions';
import { ModelRouter, type RouterEntry } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import { MemoryWorkspace } from '../src/workspace/memory';
import { call, calls, collect, say, ScriptedProvider } from './helpers';

/** Edits to files that are not there: each one fails. */
const missing = (n: number) => calls(Array.from({ length: n }, (_, i): [string, Record<string, unknown>] => ['edit_file', { path: `src/gone-${i}.css`, old_string: 'a', new_string: 'b' }]));

function agentOn(entries: RouterEntry[], careful = false) {
  return new Agent({
    router: new ModelRouter(entries),
    workspace: new MemoryWorkspace({ '/src/app.css': '.a { color: red; }\n' }),
    tools: fileTools(),
    systemPrompt: 'test',
    permissions: new PermissionPolicy('auto'),
    carefulEdits: () => careful,
  });
}

describe('edits that do not go in', () => {
  it('are counted for the model that made them, over the last six edits', () => {
    const log = [
      { ref: 'a', failed: true },
      { ref: 'b', failed: true },
      { ref: 'a', failed: false },
      { ref: 'a', failed: true },
      { ref: 'a', failed: true },
    ];
    expect(failedEdits(log, 'a')).toBe(3);
    expect(failedEdits(log, 'b')).toBe(1);
    // Older than the last six: no longer counted.
    expect(failedEdits([...log, ...Array.from({ length: 6 }, () => ({ ref: 'a', failed: false }))], 'a')).toBe(0);
  });

  it('hand the next steps to another model', async () => {
    const weak = new ScriptedProvider([missing(3)], 'weak');
    const good = new ScriptedProvider([say('Done.')], 'good');
    const agent = agentOn([
      { provider: weak, model: 'misses', contextWindow: 200_000 },
      { provider: good, model: 'lands', contextWindow: 200_000 },
    ]);
    const events = await collect(agent.run('make the page look better'));
    expect(weak.requests).toHaveLength(1);
    expect(good.requests).toHaveLength(1);
    expect(events.some((e) => e.type === 'notice' && /3 of the last 6 edits by weak:misses did not go in, so another model takes the next steps/.test(e.message))).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed' });
  });

  it('stop a change to a finished site when no other model can take over', async () => {
    const only = new ScriptedProvider([missing(4), say('Done.')], 'only');
    const events = await collect(agentOn([{ provider: only, model: 'misses', contextWindow: 200_000 }], true).run('make the page look better'));
    expect(events.some((e) => e.type === 'error' && /4 of the last 6 edits did not go in, and no other model is free/.test(e.message))).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'error', cause: 'weak-edits' });
    expect(only.requests).toHaveLength(1);
  });

  it('do not stop other tasks, which carry on with the guidance they already get', async () => {
    const only = new ScriptedProvider([missing(4), say('Done.')], 'only');
    const events = await collect(agentOn([{ provider: only, model: 'misses', contextWindow: 200_000 }]).run('build a todo app'));
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed' });
  });
});

describe('a read the editor holds back', () => {
  it('comes back to the model as the reason, and the file is not read', async () => {
    const only = new ScriptedProvider([call('read_file', { path: 'src/app.css' }), say('Done.')], 'only');
    const agent = new Agent({
      router: new ModelRouter([{ provider: only, model: 'm', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({ '/src/app.css': '.a { color: red; }\n' }),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
      guardRead: () => 'Not read yet: change one page first.',
    });
    await collect(agent.run('restyle it'));
    const result = agent.messages.find((m) => m.role === 'tool');
    expect(result).toMatchObject({ isError: true, content: expect.stringContaining('Not read yet: change one page first.') });
    expect(JSON.stringify(agent.messages)).not.toContain('color: red');
  });
});
