import { describe, expect, it } from 'vitest';
import { Agent } from '../src/agent/agent';
import { PermissionPolicy } from '../src/agent/permissions';
import { ModelRouter } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import type { Tool } from '../src/tools/types';
import { MemoryWorkspace } from '../src/workspace/memory';
import { call, collect, say, ScriptedProvider } from './helpers';

describe('a tool with a longest run is stopped there (28 Nov: a page check held a task for 45 minutes)', () => {
  it('stops waiting, aborts the call and tells the model, and the task carries on', async () => {
    let aborted = false;
    const hangs: Tool = {
      name: 'check_page',
      description: 'Check a page.',
      parameters: { type: 'object', properties: {}, required: [] },
      kind: 'read',
      maxRunMs: 50,
      label: () => 'Check the page',
      prepare: async (_args, ctx) => ({
        run: () =>
          new Promise(() => {
            ctx.signal.addEventListener('abort', () => (aborted = true));
          }),
      }),
    } as Tool;
    const provider = new ScriptedProvider([call('check_page', {}), say('done')]);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({}),
      tools: [...fileTools(), hangs],
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    const events = await collect(agent.run('check it'));
    const end = events.find((e) => e.type === 'tool_end') as { result: { isError?: boolean; content: string } };
    expect(end.result.isError).toBe(true);
    expect(end.result.content).toMatch(/^check_page did not finish within 1 minute, so it was stopped/);
    expect(aborted).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed' });
  });

  it('leaves a tool that finishes in time as it was', async () => {
    const quick: Tool = {
      name: 'check_page',
      description: 'Check a page.',
      parameters: { type: 'object', properties: {}, required: [] },
      kind: 'read',
      maxRunMs: 5_000,
      label: () => 'Check the page',
      prepare: async () => ({ run: async () => ({ content: 'Loaded: no errors.' }) }),
    } as Tool;
    const provider = new ScriptedProvider([call('check_page', {}), say('done')]);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({}),
      tools: [...fileTools(), quick],
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    const events = await collect(agent.run('check it'));
    const end = events.find((e) => e.type === 'tool_end') as { result: { isError?: boolean; content: string } };
    expect(end.result).toMatchObject({ content: 'Loaded: no errors.' });
  });
});
