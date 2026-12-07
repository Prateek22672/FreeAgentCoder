import { describe, expect, it } from 'vitest';
import { LoopWatch, ModelRouter, type RouterEntry, type RouterEvent } from '../src/providers/router';
import type { ChatRequest, Provider, StreamEvent } from '../src/providers/types';
import type { AssistantMessage } from '../src/types';

const LINE = 'We need to ensure we are not adding anything that would break the final client acceptance.';

/** A model that writes the same sentence again and again, then would finish. */
class Looping implements Provider {
  readonly id = 'cohere';
  calls = 0;
  async *stream(_req: ChatRequest): AsyncGenerator<StreamEvent> {
    this.calls++;
    for (let i = 0; i < 60; i++) yield { type: 'text', delta: `${LINE}\n\n` };
    yield { type: 'done', message: { role: 'assistant', content: 'never reached' }, stopReason: 'stop' };
  }
  async listModels(): Promise<string[]> {
    return [];
  }
}

class Fine implements Provider {
  readonly id = 'gemini';
  async *stream(_req: ChatRequest): AsyncGenerator<StreamEvent> {
    yield { type: 'text', delta: 'Writing src/App.tsx now.' };
    yield { type: 'done', message: { role: 'assistant', content: 'Writing src/App.tsx now.' }, stopReason: 'stop' };
  }
  async listModels(): Promise<string[]> {
    return [];
  }
}

describe('a reply going round in circles (14 Nov: one sentence about 60 times)', () => {
  it('is stopped at the sixth time and the step goes to another model', async () => {
    const looping = new Looping();
    const router = new ModelRouter(
      [
        { provider: looping, model: 'command-a', contextWindow: 100_000 } as RouterEntry,
        { provider: new Fine(), model: 'flash', contextWindow: 100_000 } as RouterEntry,
      ],
      { now: () => 0, sleep: async () => {} },
    );
    const events: RouterEvent[] = [];
    const gen = router.stream({ system: 's', messages: [{ role: 'user', content: 'build it' }], tools: [] });
    let next = await gen.next();
    while (!next.done) {
      events.push(next.value);
      next = await gen.next();
    }
    expect((next.value as AssistantMessage).content).toBe('Writing src/App.tsx now.');
    expect(events.some((e) => e.type === 'reset')).toBe(true);
    expect(events.some((e) => e.type === 'notice' && /the same sentence over and over/.test(e.message))).toBe(true);
    // Stopped early: six of the sixty sentences were read, not all of them.
    const shown = events.filter((e) => e.type === 'text').length;
    expect(shown).toBeLessThan(10);
  });

  it('leaves ordinary repetition alone: short lines, code fences, a few repeats', () => {
    const watch = new LoopWatch();
    expect(watch.feed('```\n}\n}\n}\n}\n}\n}\n}\n```\n')).toBe(false);
    expect(watch.feed('Done.\nDone.\nDone.\nDone.\nDone.\nDone.\nDone.\n')).toBe(false);
    for (let i = 0; i < 5; i++) expect(watch.feed(`${LINE}\n`)).toBe(false);
    expect(watch.feed(`${LINE}\n`)).toBe(true);
  });
});
