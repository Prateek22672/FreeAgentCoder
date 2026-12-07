import { describe, expect, it } from 'vitest';
import { Agent, READ_ONLY_STOP } from '../src/agent/agent';
import { ModelRouter } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import { MemoryWorkspace } from '../src/workspace/memory';
import { call, collect, say, ScriptedProvider } from './helpers';

describe('a task read as a question, asked to build (14 Nov)', () => {
  it('ends at once with a way on, instead of the model printing every file into the chat', async () => {
    const provider = new ScriptedProvider([call('write_file', { path: 'src/App.tsx', content: 'export default 1;' }), say('Here is every file you need:\n```tsx\n…\n```')]);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({}),
      tools: fileTools(),
      systemPrompt: 'test',
    });
    // Offered only the reading tools, as an "explain" task is.
    const events = await collect(agent.run('Take a look at the attached file.', { tools: ['read_file', 'list_dir', 'glob', 'grep'] } as never));
    const text = events.filter((e) => e.type === 'text').map((e) => (e as { delta: string }).delta).join('');
    expect(text).toBe(READ_ONLY_STOP);
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed' });
    // The second scripted reply (the code dump) was never asked for.
    expect(provider.remaining).toBe(1);
  });

  it('leaves a task that may write alone', async () => {
    const provider = new ScriptedProvider([call('write_file', { path: 'a.txt', content: 'hi' }), say('Done.')]);
    const agent = new Agent({ router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]), workspace: new MemoryWorkspace({}), tools: fileTools(), systemPrompt: 'test' });
    const events = await collect(agent.run('write a.txt'));
    expect(events.some((e) => e.type === 'text' && (e as { delta: string }).delta === READ_ONLY_STOP)).toBe(false);
  });
});
