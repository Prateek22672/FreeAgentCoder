import { describe, expect, it } from 'vitest';
import type { KeyView } from '../shared/protocol';
import { estimatePromptsLeft } from './advisor';

const counts = (requests = 0) => ({ requests, inputTokens: 0, outputTokens: 0, cachedTokens: 0 }) as unknown as KeyView['today'];
const key = (id: string, provider: string, dailyLeft?: number): KeyView =>
    ({
        id,
        provider,
        providerLabel: provider,
        label: id,
        last4: '0000',
        source: 'user',
        enabled: true,
        status: 'active',
        today: counts(),
        month: counts(),
        window: counts(),
        quota: dailyLeft === undefined ? undefined : { capturedAt: 1_000, windows: [{ dimension: 'requests', period: 'day', limit: 1_000, remaining: dailyLeft }] },
    }) as unknown as KeyView;

describe('prompts left counts only keys that can take a build (the owner, 28 Nov: "27+ prompts left" while builds paused)', () => {
  it("leaves Groq's requests out, and says so", () => {
    const left = estimatePromptsLeft({
      keys: [key('groq-1', 'groq', 900), key('groq-2', 'groq', 900), key('gem', 'gemini')],
      learnedLimits: { gem: 20 },
      recent: { tasks: 0, requests: 0 },
      now: 2_000,
    });
    // Only Gemini's 20 requests, at the typical requests a prompt: nowhere near the 1,800 Groq requests.
    expect(left.requestsLeft).toBe(20);
    expect(left.basis).toContain('2 Groq keys are left out');
  });

  it('says it cannot tell when only Groq reports a limit', () => {
    const left = estimatePromptsLeft({ keys: [key('groq-1', 'groq', 900), key('nv', 'nvidia')], learnedLimits: {}, recent: { tasks: 0, requests: 0 }, now: 2_000 });
    expect(left.value).toBeUndefined();
  });
});
