import { describe, expect, it } from 'vitest';
import { Agent } from '../src/agent/agent';
import { PermissionPolicy } from '../src/agent/permissions';
import { ModelRouter } from '../src/providers/router';
import { MemoryWorkspace } from '../src/workspace/memory';
import { collect, say, ScriptedProvider, type Step } from './helpers';
import { SYSTEM_NOTE } from '../src/agent/view';

function setup(script: Step[], reviewCompletion: NonNullable<ConstructorParameters<typeof Agent>[0]['reviewCompletion']>) {
  const provider = new ScriptedProvider(script);
  const agent = new Agent({
    router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
    workspace: new MemoryWorkspace({}),
    tools: [],
    systemPrompt: 'test',
    permissions: new PermissionPolicy('auto'),
    reviewCompletion,
  });
  return { provider, agent };
}

describe('Agent completion review', () => {
  it('sends the model back to work when the review finds something missing', async () => {
    let reviews = 0;
    const { provider, agent } = setup([say('Done, the app is ready.'), say('Ran flutter analyze; no issues.')], () =>
      reviews++ === 0 ? 'Run flutter analyze before finishing.' : undefined,
    );

    const events = await collect(agent.run('build the app'));

    expect(provider.requests).toHaveLength(2);
    expect(provider.requests[1]!.messages.some((m) => m.role === 'user' && m.content === `${SYSTEM_NOTE}Run flutter analyze before finishing.`)).toBe(true);
    expect(events.some((e) => e.type === 'notice' && e.message.includes('not finished yet'))).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed' });
  });

  it('gives up after two reviews so a turn can always end', async () => {
    const { provider, agent } = setup([say('one'), say('two'), say('three')], () => 'still missing checks');
    const events = await collect(agent.run('build the app'));
    expect(provider.requests).toHaveLength(3);
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed' });
  });

  // 9 Dec: a summary check used the first send-back, "lazy is not defined" the second, and "Suspense is not defined"
  // shipped. Work that does not open at all gets two more; nothing else does.
  it('after the two reviews, sends work back up to twice more only when it does not open at all', async () => {
    const asked: (boolean | undefined)[] = [];
    const { provider, agent } = setup([say('one'), say('two'), say('three'), say('four'), say('five'), say('six')], (_message, options) => {
      asked.push(options?.onlyBroken);
      return options?.onlyBroken ? { feedback: 'The page throws: Suspense is not defined.', broken: true } : 'still missing checks';
    });
    const events = await collect(agent.run('build the app'));
    expect(provider.requests).toHaveLength(5);
    expect(asked).toEqual([undefined, undefined, true, true]);
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed' });
  });

  it('does not take a review that is not about broken work once the two are used', async () => {
    const { provider, agent } = setup([say('one'), say('two'), say('three'), say('four')], (_message, options) =>
      options?.onlyBroken ? { feedback: 'A button does nothing.' } : 'still missing checks',
    );
    await collect(agent.run('build the app'));
    expect(provider.requests).toHaveLength(3);
  });
});
