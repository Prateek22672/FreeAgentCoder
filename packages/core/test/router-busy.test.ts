import { afterEach, describe, expect, it, vi } from 'vitest';
import { isOverloaded, ProviderError } from '../src/providers/errors';
import { OpenAICompatProvider } from '../src/providers/openai';
import { congestedReplyFor, firstReplyFor, ModelRouter, type RouterEntry, type RouterEvent } from '../src/providers/router';
import type { AssistantMessage } from '../src/types';
import { say, ScriptedProvider, type Step } from './helpers';

const silent: Step = () => new ProviderError('gemini: no reply from the model in 45s', 'network', { overloaded: true });
const highDemand: Step = () => new ProviderError('gemini: This model is currently experiencing high demand.', 'server', { status: 503 });

function entry(provider: ScriptedProvider, model: string): RouterEntry & { provider: ScriptedProvider } {
  return { provider, model, contextWindow: 100_000 } as RouterEntry & { provider: ScriptedProvider };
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

describe('busy models', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sets a model that never replied aside for three minutes, not for the next step', async () => {
    let now = 0;
    const newest = entry(new ScriptedProvider([silent, say('newest is back')], 'gemini'), 'gemini-3.8-flash');
    const older = entry(new ScriptedProvider([say('step 1'), say('step 2'), say('step 3')], 'gemini'), 'gemini-3.6-flash');
    const router = new ModelRouter([newest, older], { now: () => now, sleep: async () => {} });

    const first = await drive(router);
    expect(first.message.content).toBe('step 1');
    expect(first.events).toContainEqual({
      type: 'notice',
      message: 'gemini:gemini-3.8-flash failed (45s with no reply: busy at the provider); switching to gemini:gemini-3.6-flash.',
    });
    now += 60_000;
    expect((await drive(router)).message.content).toBe('step 2');
    now += 90_000;
    expect((await drive(router)).message.content).toBe('step 3');
    expect(newest.provider.requests).toHaveLength(1);

    now += 60_000;
    expect((await drive(router)).message.content).toBe('newest is back');
  });

  it('goes back once to the model a task left only because it was busy, and never after a failure (14 Nov)', async () => {
    // Gemini busy for a minute kept a whole build on a model that made one call a step: 138 steps, 3.06M tokens.
    let now = 0;
    const gemini = entry(new ScriptedProvider([silent, say('gemini is back'), say('gemini again'), () => new ProviderError('internal', 'server', { status: 500 })], 'gemini'), 'gemini-3.8-flash');
    const nvidia = entry(new ScriptedProvider([say('n1'), say('n2'), say('n3'), say('n4')], 'nvidia'), 'nemotron');
    const router = new ModelRouter([gemini, nvidia], { now: () => now, sleep: async () => {} });

    expect((await drive(router)).message.content).toBe('n1');
    now += 60_000;
    // Still set aside: the task stays where it is.
    expect((await drive(router)).message.content).toBe('n2');
    now += 10 * 60_000;
    const back = await drive(router);
    expect(back.message.content).toBe('gemini is back');
    expect(back.events).toContainEqual({ type: 'notice', message: 'gemini:gemini-3.8-flash can answer again, so the task goes back to it.' });
    expect((await drive(router)).message.content).toBe('gemini again');
    // A failure moves it on, and it stays on the new one: only one return a task.
    expect((await drive(router)).message.content).toBe('n3');
    now += 60 * 60_000;
    expect((await drive(router)).message.content).toBe('n4');
  });

  it('goes back each time the model was only busy, at most three times a task (17 Dec)', async () => {
    // Gemini was busy a second time and the rest of a 2M-token build ran on the fallback.
    let now = 0;
    const busySpell = [silent, say('gemini')];
    const gemini = entry(new ScriptedProvider([...busySpell, ...busySpell, ...busySpell, silent, say('next task')], 'gemini'), 'gemini-3.8-flash');
    const nvidia = entry(new ScriptedProvider(Array.from({ length: 8 }, (_, i) => say(`n${i}`)), 'nvidia'), 'nemotron');
    const router = new ModelRouter([gemini, nvidia], { now: () => now, sleep: async () => {} });

    for (let spell = 0; spell < 3; spell++) {
      expect((await drive(router)).message.content).toMatch(/^n/);
      now += 4 * 60_000;
      expect((await drive(router)).message.content).toBe('gemini');
    }
    // A fourth busy spell: the task stays on the fallback.
    expect((await drive(router)).message.content).toMatch(/^n/);
    now += 4 * 60_000;
    expect((await drive(router)).message.content).toMatch(/^n/);
    expect(gemini.provider.requests).toHaveLength(7);
    // A new task starts on the best model again.
    router.newTask();
    expect((await drive(router)).message.content).toBe('next task');
  });

  it("gives the provider's other models a shorter wait while one has just been busy, for five minutes", async () => {
    // Four Gemini models in a row each got 40 to 56 seconds; the task's first reply came after nearly three minutes.
    let now = 0;
    const newest = entry(new ScriptedProvider([silent, say('3.8 is back')], 'gemini'), 'gemini-3.8-flash');
    const older = entry(new ScriptedProvider([say('from 3.6')], 'gemini'), 'gemini-3.6-flash');
    const nvidia = entry(new ScriptedProvider([say('never asked')], 'nvidia'), 'nemotron');
    const router = new ModelRouter([newest, older, nvidia], { now: () => now, sleep: async () => {} });

    expect((await drive(router)).message.content).toBe('from 3.6');
    const congested = older.provider.requests[0]!.firstReplyMs!;
    expect(congested).toBeLessThan(newest.provider.requests[0]!.firstReplyMs!);
    expect(congested).toBe(congestedReplyFor(0));
    now += 6 * 60_000;
    expect((await drive(router)).message.content).toBe('3.8 is back');
    expect(newest.provider.requests[1]!.firstReplyMs).toBe(firstReplyFor(0));
  });

  it('sets the model aside for every key, since the provider is busy, not the key', async () => {
    const keyA = entry(new ScriptedProvider([highDemand], 'gemini'), 'gemini-3.8-flash');
    const keyB = entry(new ScriptedProvider([say('never asked')], 'gemini'), 'gemini-3.8-flash');
    const other = entry(new ScriptedProvider([say('from 3.6')], 'gemini'), 'gemini-3.6-flash');
    // keyB comes before 3.6, so it is only skipped if the router knows 3.8 itself is busy.
    const router = new ModelRouter([keyA, keyB, other], { now: () => 0, sleep: async () => {} });

    expect((await drive(router)).message.content).toBe('from 3.6');
    expect(keyB.provider.requests).toHaveLength(0);
  });

  it('stays aside longer while it stays busy, and is forgotten once it answers', async () => {
    let now = 0;
    const newest = entry(new ScriptedProvider([silent, silent, say('back')], 'gemini'), 'gemini-3.8-flash');
    const older = entry(new ScriptedProvider(Array.from({ length: 6 }, (_, i) => say(`older ${i}`)), 'gemini'), 'gemini-3.6-flash');
    const router = new ModelRouter([newest, older], { now: () => now, sleep: async () => {} });

    await drive(router); // busy: aside for 3 min
    now += 4 * 60_000;
    router.newTask();
    await drive(router); // busy again: aside for 6 min
    now += 4 * 60_000;
    router.newTask();
    await drive(router);
    expect(newest.provider.requests).toHaveLength(2);
    now += 3 * 60_000;
    router.newTask();
    expect((await drive(router)).message.content).toBe('back');
  });

  it('still uses a busy model when nothing else is left, without waiting for it', async () => {
    const slept: number[] = [];
    const newest = entry(new ScriptedProvider([silent, say('slow but here')], 'gemini'), 'gemini-3.8-flash');
    const older = entry(new ScriptedProvider([say('older'), () => new ProviderError('quota', 'rate_limit', { retryAfterMs: 3_600_000 })], 'gemini'), 'gemini-3.6-flash');
    const router = new ModelRouter([newest, older], { now: () => 0, sleep: async (ms) => void slept.push(ms) });

    await drive(router);
    expect((await drive(router)).message.content).toBe('slow but here');
    expect(slept).toEqual([]);
  });

  it('gives a model less time to start only when another can take over', async () => {
    const solo = entry(new ScriptedProvider([say('ok')], 'gemini'), 'gemini-3.8-flash');
    await drive(new ModelRouter([solo], { sleep: async () => {} }));
    expect(solo.provider.requests[0]!.firstReplyMs).toBeUndefined();

    const first = entry(new ScriptedProvider([say('ok')], 'gemini'), 'gemini-3.8-flash');
    const second = entry(new ScriptedProvider([], 'groq'), 'gpt-oss-120b');
    await drive(new ModelRouter([first, second], { sleep: async () => {} }));
    expect(first.provider.requests[0]!.firstReplyMs).toBe(firstReplyFor(10));

    const patient = { ...entry(new ScriptedProvider([say('ok')], 'trial'), 'deep'), firstReplyMs: 120_000 };
    await drive(new ModelRouter([patient, second], { sleep: async () => {} }));
    expect(patient.provider.requests[0]!.firstReplyMs).toBe(120_000);
  });

  it('keeps busy models across a restart, and drops ones whose time has passed', async () => {
    let now = 0;
    const newest = entry(new ScriptedProvider([silent], 'gemini'), 'gemini-3.8-flash');
    const older = entry(new ScriptedProvider([say('older')], 'gemini'), 'gemini-3.6-flash');
    const router = new ModelRouter([newest, older], { now: () => now, sleep: async () => {} });
    await drive(router);
    const saved = router.busyModels();
    expect(saved).toEqual({ 'gemini:gemini-3.8-flash': 3 * 60_000 });

    now = 60_000;
    const fresh = entry(new ScriptedProvider([say('never asked')], 'gemini'), 'gemini-3.8-flash');
    const fallback = entry(new ScriptedProvider([say('older after restart')], 'gemini'), 'gemini-3.6-flash');
    const restarted = new ModelRouter([fresh, fallback], { now: () => now, sleep: async () => {} });
    restarted.restoreBusy({ ...saved, 'gemini:gemini-3.5-flash': 30_000, 'junk': 'x' as unknown as number });
    expect((await drive(restarted)).message.content).toBe('older after restart');
    expect(restarted.busyModels()).toEqual({ 'gemini:gemini-3.8-flash': 3 * 60_000 });
  });

  it('allows more time for a big request, within limits', () => {
    expect(firstReplyFor(2_000)).toBe(32_000);
    expect(firstReplyFor(20_000)).toBe(50_000);
    expect(firstReplyFor(500_000)).toBe(75_000);
  });

  it('reads "high demand" and a 503 as busy, a dropped connection as not', () => {
    expect(isOverloaded(new ProviderError('gemini: This model is currently experiencing high demand.', 'server'))).toBe(true);
    expect(isOverloaded(new ProviderError('upstream', 'server', { status: 503 }))).toBe(true);
    expect(isOverloaded(new ProviderError('gemini: fetch failed', 'network'))).toBe(false);
    expect(isOverloaded(new ProviderError('internal error', 'server', { status: 500 }))).toBe(false);
  });

  it('the provider gives up on a model that sends nothing by the deadline, and calls it busy', async () => {
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason), { once: true })),
    );
    const provider = new OpenAICompatProvider({ id: 'gemini', baseURL: 'https://example.test', apiKey: 'k' });
    const started = Date.now();
    const run = async () => {
      for await (const _event of provider.stream({ model: 'gemini-3.8-flash', system: '', messages: [{ role: 'user', content: 'hi' }], tools: [], firstReplyMs: 50 })) {
        // nothing arrives
      }
    };
    const error = await run().then(
      () => undefined,
      (e: unknown) => e as ProviderError,
    );
    expect(error).toBeInstanceOf(ProviderError);
    expect(error!.overloaded).toBe(true);
    expect(error!.message).toBe('gemini: no reply from the model in 0s');
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});

describe('a connection that drops for a moment', () => {
  const offline: Step = () => new ProviderError('fetch failed', 'network');

  it('waits for it and starts again from the strongest model, instead of walking down to the weakest', async () => {
    const waits: number[] = [];
    const gemini = entry(new ScriptedProvider([offline, say('from gemini')], 'gemini'), 'gemini-3.8-flash');
    const nvidia = entry(new ScriptedProvider([offline], 'nvidia'), 'nemotron');
    const groq = entry(new ScriptedProvider([offline], 'groq'), 'gpt-oss');
    const free = entry(new ScriptedProvider([say('from the free router')], 'openrouter'), 'openrouter/free');
    const router = new ModelRouter([gemini, nvidia, groq, free], { now: () => 0, sleep: async (ms) => void waits.push(ms) });

    const { events, message } = await drive(router);
    expect(message.content).toBe('from gemini');
    expect(free.provider.requests).toHaveLength(0);
    expect(waits).toContain(3_000);
    expect(events).toContainEqual({
      type: 'notice',
      message: '3 providers in a row could not be reached, so the connection here looks down. Waiting 3s, then trying gemini:gemini-3.8-flash again…',
    });
  });

  it('still moves on when one provider is down and the others answer', async () => {
    const gemini = entry(new ScriptedProvider([offline], 'gemini'), 'gemini-3.8-flash');
    const nvidia = entry(new ScriptedProvider([say('from nvidia')], 'nvidia'), 'nemotron');
    const router = new ModelRouter([gemini, nvidia], { now: () => 0, sleep: async () => {} });
    expect((await drive(router)).message.content).toBe('from nvidia');
  });
});

describe('an overloaded provider', () => {
  it('sets its other models aside once two in a row were busy, and goes to another provider (14 Nov: four Gemini models waited on in turn)', async () => {
    const now = 0;
    const g1 = entry(new ScriptedProvider([silent], 'gemini'), 'gemini-3.8-flash');
    const g2 = entry(new ScriptedProvider([silent], 'gemini'), 'gemini-3.6-flash');
    const g3 = entry(new ScriptedProvider([say('gemini 3')], 'gemini'), 'gemini-3.7-flash');
    const nv = entry(new ScriptedProvider([say('from nvidia')], 'nvidia'), 'nemotron');
    const router = new ModelRouter([g1, g2, g3, nv], { now: () => now, sleep: async () => {} });
    expect((await drive(router)).message.content).toBe('from nvidia');
    expect(g3.provider.requests).toHaveLength(0);
  });
});
