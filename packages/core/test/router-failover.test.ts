import { describe, expect, it } from 'vitest';
import { classify, ProviderError } from '../src/providers/errors';
import { ModelRouter, type RouterEntry, type RouterEvent } from '../src/providers/router';
import type { AssistantMessage } from '../src/types';
import { say, ScriptedProvider, type Step } from './helpers';

const fail = (kind: ProviderError['kind'], retryAfterMs?: number): Step => () => new ProviderError(`boom (${kind})`, kind, { retryAfterMs });

function entry(id: string, script: Step[]): RouterEntry & { provider: ScriptedProvider } {
  return { provider: new ScriptedProvider(script, id), model: `${id}-model`, contextWindow: 100_000 } as RouterEntry & { provider: ScriptedProvider };
}

async function drive(router: ModelRouter) {
  const events: RouterEvent[] = [];
  const gen = router.stream({ system: 's', messages: [{ role: 'user', content: 'hi' }], tools: [] });
  let next = await gen.next();
  while (!next.done) {
    events.push(next.value);
    next = await gen.next();
  }
  return { events, message: next.value as AssistantMessage };
}

describe('a model whose day is spent', () => {
  it('is never tried while set aside, and is used again once its day comes back', async () => {
    // 16 Dec: every run began by trying five spent Gemini models in turn, the last one a 44 s wait.
    let now = 1_000;
    const spent = entry('spent', [say('spent is back')]);
    const other = entry('other', [say('o1')]);
    const router = new ModelRouter([spent, other], { now: () => now, sleep: async () => {} });
    router.setAside(spent, 50_000);
    expect((await drive(router)).message.content).toBe('o1');
    expect(spent.provider.requests).toHaveLength(0);
    // A time already past sets nothing aside.
    router.setAside(other, 500);
    now = 50_001;
    router.newTask();
    expect((await drive(router)).message.content).toBe('spent is back');
  });
});

describe('ModelRouter failover speed', () => {
  it('fails over at once on a server error and skips the broken model while it cools down', async () => {
    let now = 0;
    const slept: number[] = [];
    const a = entry('a', [fail('server'), say('a is back')]);
    const b = entry('b', [say('b1'), say('b2')]);
    const router = new ModelRouter([a, b], { now: () => now, sleep: async (ms) => void slept.push(ms) });

    expect((await drive(router)).message.content).toBe('b1');
    expect(slept).toEqual([]);
    expect((await drive(router)).message.content).toBe('b2');
    expect(a.provider.requests).toHaveLength(1);

    now += 31_000;
    expect((await drive(router)).message.content).toBe('a is back');
  });

  it('still retries a server error in place when no other model can answer', async () => {
    const slept: number[] = [];
    const a = entry('a', [fail('server'), say('ok')]);
    const router = new ModelRouter([a], { sleep: async (ms) => void slept.push(ms) });
    expect((await drive(router)).message.content).toBe('ok');
    expect(slept).toEqual([1_500]);
  });

  it('waits a short per-minute limit out once on the same model, and switches on the second', async () => {
    // Cline, Roo and Kilo all wait on the model; every switch started a model cold (run 5: 32 switches, 12 models).
    const slept: number[] = [];
    const once = entry('once', [fail('rate_limit', 5_000), say('once ok')]);
    const other = entry('other', [say('from other')]);
    expect((await drive(new ModelRouter([once, other], { sleep: async (ms) => void slept.push(ms) }))).message.content).toBe('once ok');
    expect(slept).toEqual([5_250]);
    const twice = entry('a', [fail('rate_limit', 5_000), fail('rate_limit', 5_000)]);
    const b = entry('b', [say('from b')]);
    expect((await drive(new ModelRouter([twice, b], { sleep: async () => {} }))).message.content).toBe('from b');
  });

  it('never waits on a daily limit: the model is parked for hours and the next one answers', async () => {
    let now = 0;
    const slept: number[] = [];
    const daily: Step = () => new ProviderError('gemini: Quota exceeded for metric generate_content_free_tier_requests, limit: 20 PerDay', 'rate_limit', { scope: 'day' });
    const a = entry('a', [daily, say('a again')]);
    const b = entry('b', [say('b1'), say('b2')]);
    const router = new ModelRouter([a, b], { now: () => now, sleep: async (ms) => void slept.push(ms) });
    expect((await drive(router)).message.content).toBe('b1');
    expect(slept).toEqual([]);
    now += 60 * 60_000;
    router.newTask();
    expect((await drive(router)).message.content).toBe('b2');
    expect(a.provider.requests).toHaveLength(1);
  });

  it('backs off for longer after repeated failures and resets after a success', async () => {
    let now = 0;
    const a = entry('a', [fail('server'), fail('server'), say('a ok')]);
    const b = entry('b', [say('b1'), say('b2'), say('b3')]);
    const router = new ModelRouter([a, b], { now: () => now, sleep: async () => {} });

    expect((await drive(router)).message.content).toBe('b1'); // a parked for 30s
    now += 31_000;
    router.newTask();
    expect((await drive(router)).message.content).toBe('b2'); // a fails again, parked for 60s
    now += 31_000;
    router.newTask();
    expect((await drive(router)).message.content).toBe('b3'); // a still cooling
    expect(a.provider.requests).toHaveLength(2);
    now += 31_000;
    router.newTask();
    expect((await drive(router)).message.content).toBe('a ok');
  });

  it('parks a model that rejects the request instead of retrying it every step', async () => {
    const a = entry('a', [fail('bad_request')]);
    const b = entry('b', [say('b1'), say('b2')]);
    const router = new ModelRouter([a, b], { now: () => 0, sleep: async () => {} });
    await drive(router);
    await drive(router);
    expect(a.provider.requests).toHaveLength(1);
  });

  it('parks a model that keeps hitting rate limits for longer each time', async () => {
    let now = 0;
    // Each time: one wait in place, a second limit, then parked (15 s, then 30 s).
    const a = entry('a', [fail('rate_limit', 1_000), fail('rate_limit', 1_000), fail('rate_limit', 1_000), fail('rate_limit', 1_000), say('a ok')]);
    const b = entry('b', [say('b1'), say('b2'), say('b3'), say('b4')]);
    const router = new ModelRouter([a, b], { now: () => now, sleep: async () => {} });

    expect((await drive(router)).message.content).toBe('b1'); // a parked 15s
    now += 16_000;
    router.newTask();
    expect((await drive(router)).message.content).toBe('b2'); // a limited again, parked 30s
    now += 16_000;
    router.newTask();
    expect((await drive(router)).message.content).toBe('b3'); // a still parked
    expect(a.provider.requests).toHaveLength(4);
    now += 15_000;
    router.newTask();
    expect((await drive(router)).message.content).toBe('a ok');
  });

  it('waits a short cooldown out for a strong model when the step needs one, instead of going to a fallback', async () => {
    let now = 0;
    const slept: number[] = [];
    const strong = entry('strong', [fail('rate_limit', 4_000), say('strong ok')]);
    const weak = { ...entry('weak', [say('weak')]), fallback: true };
    const router = new ModelRouter([strong, weak], { now: () => now, sleep: async (ms) => { slept.push(ms); now += ms; } });
    const gen = router.stream({ system: 's', messages: [{ role: 'user', content: 'hi' }], tools: [], strong: true });
    let next = await gen.next();
    const notices: string[] = [];
    while (!next.done) {
      if (next.value.type === 'notice') notices.push(next.value.message);
      next = await gen.next();
    }
    expect(next.value.content).toBe('strong ok');
    expect(weak.provider.requests).toHaveLength(0);
    expect(slept.some((ms) => ms > 0 && ms <= 90_000)).toBe(true);
    expect(notices.some((m) => /needs a strong model, so it waits|waiting \d+s on it rather than switching/.test(m))).toBe(true);
    // An ordinary step waits a short limit out once too, and takes the fallback only when it comes again.
    const plain = new ModelRouter([entry('s2', [fail('rate_limit', 4_000), fail('rate_limit', 4_000)]), { ...entry('w2', [say('weak answered')]), fallback: true }], { now: () => 0, sleep: async () => {} });
    expect((await drive(plain)).message.content).toBe('weak answered');
  });

  it('keeps a task on the model that answered its last step, and starts the next task on the best one', async () => {
    let now = 0;
    const a = entry('a', [fail('server'), say('a next task')]);
    const b = entry('b', [say('b1'), say('b2'), say('b3')]);
    const router = new ModelRouter([a, b], { now: () => now, sleep: async () => {} });

    expect((await drive(router)).message.content).toBe('b1'); // a failed, b took the step
    now += 60_000; // a has cooled down, but the task stays on b: no flip back
    expect((await drive(router)).message.content).toBe('b2');
    expect(a.provider.requests).toHaveLength(1);
    router.newTask();
    expect((await drive(router)).message.content).toBe('a next task');
  });

  it('moves a task on when its model fails, and stays on the new one', async () => {
    let now = 0;
    const a = entry('a', [say('a1'), fail('server'), say('a again')]);
    const b = entry('b', [say('b1'), say('b2')]);
    const router = new ModelRouter([a, b], { now: () => now, sleep: async () => {} });

    expect((await drive(router)).message.content).toBe('a1');
    expect((await drive(router)).message.content).toBe('b1'); // a failed mid-task
    now += 60_000;
    expect((await drive(router)).message.content).toBe('b2');
    expect(a.provider.requests).toHaveLength(2);
  });
});

describe('an account the provider has switched off', () => {
  it('is a dead key, not a bad request to try again later', () => {
    // 16 Dec: Groq answered 400 with these words for every model of the key.
    expect(classify(400, '', 'Organization has been restricted. Please reach out to support if you believe this was in error.')).toBe('auth');
    expect(classify(400, 'organization_restricted', 'nope')).toBe('auth');
    expect(classify(400, '', 'Your account is suspended')).toBe('auth');
    expect(classify(400, '', 'messages: must not be empty')).toBe('bad_request');
  });
});
