import { describe, expect, it } from 'vitest';
import { Agent } from '../src/agent/agent';
import { exploreTool } from '../src/agent/explore';
import { ModelRouter } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import { MemoryWorkspace } from '../src/workspace/memory';
import { call, collect, lastToolResult, say, ScriptedProvider } from './helpers';

describe('the explore helper', () => {
  const files = { '/src/auth.ts': 'export function signIn(email: string) {\n  return email;\n}\n', '/src/app.ts': 'import { signIn } from "./auth";\n' };

  it('answers the task with a short summary, read-only, on its own model', async () => {
    // The helper's own fast model: it searches, then answers.
    const fast = new ScriptedProvider([call('grep', { pattern: 'signIn' }), say('Sign-in is src/auth.ts:1 (signIn), called from src/app.ts:1.')], 'fast');
    // The task's model: asks the helper, then finishes.
    const main = new ScriptedProvider([call('explore', { question: 'Where is sign-in handled?' }), say('Done.')], 'main');
    const ws = new MemoryWorkspace(files);
    const agent = new Agent({
      router: new ModelRouter([{ provider: main, model: 'strong', contextWindow: 200_000 }]),
      workspace: ws,
      tools: [...fileTools(), exploreTool(async () => new ModelRouter([{ provider: fast, model: 'fast', contextWindow: 128_000 }]))],
      systemPrompt: 'test',
    });
    const events = await collect(agent.run('Where is sign-in handled?'));
    expect(lastToolResult(events)).toBe('Sign-in is src/auth.ts:1 (signIn), called from src/app.ts:1.');
    // The task's own history holds the summary, not the grep output the helper read.
    const secondCall = JSON.stringify(main.requests[1]!.messages);
    expect(secondCall).toContain('src/auth.ts:1 (signIn)');
    expect(secondCall).not.toContain('return email');
    // The helper was offered only tools that read.
    expect(fast.requests[0]!.tools?.map((t) => t.name).sort()).toEqual(['glob', 'grep', 'list_dir', 'read_file']);
  });

  it('says to search by hand when no fast model is ready', async () => {
    const main = new ScriptedProvider([call('explore', { question: 'Where is sign-in?' }), say('Done.')], 'main');
    const agent = new Agent({
      router: new ModelRouter([{ provider: main, model: 'strong', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace(files),
      tools: [...fileTools(), exploreTool(async () => undefined)],
      systemPrompt: 'test',
    });
    const events = await collect(agent.run('Where is sign-in?'));
    expect(lastToolResult(events)).toMatch(/no fast model/);
  });
});
