import { describe, expect, it } from 'vitest';
import { ModelRouter, type RouterEntry, type RouterEvent } from '../src/providers/router';
import type { StreamEvent } from '../src/providers/types';
import type { AssistantMessage } from '../src/types';
import { say, ScriptedProvider } from './helpers';

/** A model that only thinks, ten seconds a thought on the router's clock, and answers after `thoughts` of them. */
function thinker(clock: { now: number }, thoughts: number) {
  let calls = 0;
  return {
    id: 'nvidia',
    get calls() {
      return calls;
    },
    async *stream(): AsyncGenerator<StreamEvent> {
      calls++;
      for (let i = 0; i < thoughts; i++) {
        clock.now += 10_000;
        yield { type: 'reasoning', delta: `thought ${i} ` };
      }
      yield { type: 'text', delta: 'late answer' };
      yield { type: 'done', message: { role: 'assistant', content: 'late answer' } as AssistantMessage, stopReason: 'end' };
    },
    async listModels() {
      return [];
    },
  };
}

async function drive(router: ModelRouter, strong = false) {
  const events: RouterEvent[] = [];
  const gen = router.stream({ system: 's', messages: [{ role: 'user', content: 'hi' }], tools: [], strong });
  let next = await gen.next();
  while (!next.done) {
    events.push(next.value);
    next = await gen.next();
  }
  return { events, message: next.value as AssistantMessage };
}

describe('a model that thinks for minutes without answering (Nemotron Ultra, 2m 38s on one step, 28 Nov)', () => {
  it('is set aside after 100 seconds of thinking when another model can take over', async () => {
    const clock = { now: 0 };
    const slow = thinker(clock, 30);
    const quick = new ScriptedProvider([say('quick answer')], 'gemini');
    const router = new ModelRouter(
      [
        { provider: slow, model: 'ultra', contextWindow: 100_000 } as unknown as RouterEntry,
        { provider: quick, model: 'flash', contextWindow: 100_000 } as unknown as RouterEntry,
      ],
      { now: () => clock.now, sleep: async () => {} },
    );
    const { events, message } = await drive(router);
    expect(message.content).toBe('quick answer');
    expect(events).toContainEqual({ type: 'notice', message: 'nvidia:ultra failed (it thought for over 100s without answering); switching to gemini:flash.' });
  });

  it('is waited for when it thinks less than that, on a hard task held to strong models, or when it is the only one', async () => {
    const short = { now: 0 };
    const quickThinker = new ModelRouter([{ provider: thinker(short, 5), model: 'ultra', contextWindow: 100_000 } as unknown as RouterEntry, { provider: new ScriptedProvider([say('unused')], 'gemini'), model: 'flash', contextWindow: 100_000 } as unknown as RouterEntry], {
      now: () => short.now,
      sleep: async () => {},
    });
    expect((await drive(quickThinker)).message.content).toBe('late answer');

    const strong = { now: 0 };
    const held = new ModelRouter([{ provider: thinker(strong, 30), model: 'ultra', contextWindow: 100_000 } as unknown as RouterEntry, { provider: new ScriptedProvider([say('unused')], 'gemini'), model: 'flash', contextWindow: 100_000 } as unknown as RouterEntry], {
      now: () => strong.now,
      sleep: async () => {},
    });
    expect((await drive(held, true)).message.content).toBe('late answer');

    const alone = { now: 0 };
    const only = new ModelRouter([{ provider: thinker(alone, 30), model: 'ultra', contextWindow: 100_000 } as unknown as RouterEntry], { now: () => alone.now, sleep: async () => {} });
    expect((await drive(only)).message.content).toBe('late answer');
  });
});
