import { describe, expect, it } from 'vitest';
import { afterTokenLimit, explainError, isContextTooLarge, isLimitFailure, recoveryFor } from './recovery';

const everyFailed = (...lines: string[]) => `Every model failed:\n${lines.map((line) => `  • ${line}`).join('\n')}`;

describe('recoveryFor', () => {
    it('waits out temporary problems, longer the second time', () => {
        const message = everyFailed('groq:openai/gpt-oss-120b (College): groq: Rate limit reached on requests per minute', 'gemini:gemini-3.8-flash (Personal): gemini: 503 overloaded');
        expect(recoveryFor(message, 0)?.delayMs).toBe(30_000);
        expect(recoveryFor(message, 1)?.delayMs).toBe(90_000);
        expect(recoveryFor(message, 2)).toBeUndefined();
    });

    it('says when the connection dropped', () => {
        expect(recoveryFor('fetch failed', 0)?.explanation).toMatch(/connection/);
    });

    it('does not wait on daily limits, which will not reset in a minute', () => {
        const message = everyFailed('groq:m (College): groq: rate limit on tokens per day (TPD)', "gemini:m (Personal): gemini: rate limit GenerateRequestsPerDayPerProjectPerModel");
        expect(recoveryFor(message, 0)).toBeUndefined();
    });

    it('still waits when one key is only rate-limited per minute', () => {
        const message = everyFailed('groq:m (College): groq: rate limit on tokens per day (TPD)', 'cerebras:m (Backup): cerebras: 429 too many requests');
        expect(recoveryFor(message, 0)?.delayMs).toBe(30_000);
    });

    it('never retries rejected keys or an oversized conversation', () => {
        expect(recoveryFor(everyFailed('groq:m (College): groq: invalid API key (401)'), 0)).toBeUndefined();
        expect(recoveryFor('The conversation (~900000 tokens) is larger than any configured model accepts (128000).', 0)).toBeUndefined();
    });
});

describe('explainError', () => {
    it('turns daily limits into a clear next step', () => {
        const explained = explainError(everyFailed('groq:m (College): groq: rate limit on tokens per day (TPD)'));
        expect(explained.title).toBe("Sorry, today's free limits on your keys are used up");
        expect(explained.action).toBe('openKeys');
    });

    it('recognizes rejected keys, no connection and busy models', () => {
        expect(explainError(everyFailed('gemini:m (Personal): gemini: API key not valid'))).toMatchObject({ title: 'Your keys were rejected by their providers', action: 'openKeys' });
        expect(explainError(everyFailed('groq:m (College): fetch failed', 'gemini:m (Personal): ETIMEDOUT')).title).toBe("Couldn't reach the AI providers");
        expect(explainError(everyFailed('groq:m (College): 503 overloaded')).title).toBe('Every model is busy or rate-limited');
    });

    it('explains an oversized conversation and a missing key', () => {
        expect(explainError('The conversation is larger than any configured model accepts.').title).toMatch(/too long/);
        expect(explainError('No model is configured').title).toBe('No API key is ready to use');
    });

    it('falls back to plain wording for anything else', () => {
        expect(explainError(everyFailed('groq:m (College): 400 invalid tool schema')).title).toBe('None of your keys could complete this request');
        expect(explainError('Something odd happened').title).toMatch(/unexpected error/);
    });

    it('says what a deliberate stop was for, never "an unexpected error"', () => {
        const repeated = explainError(
            "Stopped: the same error came back 5 times (edit_file: <path> already exists and you haven't read it in this session.). More attempts would not help. Nothing is lost; say what to try, or press Continue for one more go.",
        );
        expect(repeated.title).toBe('Stopped: the same mistake came back 5 times');
        expect(repeated.hint).toContain("already exists and you haven't read it");
        const failing = explainError('Stopped after 6 steps in a row where every tool call failed (last: run_command: Exit code: 1). Nothing is lost; send a message to continue.');
        expect(failing.title).toBe('Stopped after 6 failed steps in a row');
        expect(failing.hint).toContain('run_command: Exit code: 1');
    });

    it('detects an oversized conversation', () => {
        expect(isContextTooLarge('The conversation (~9 tokens) is larger than any configured model accepts (8).')).toBe(true);
        expect(isContextTooLarge('rate limit')).toBe(false);
    });

    it('explains models that are too small for the task, and does not wait for them', () => {
        const message = 'The models available right now are too small for this task: they take about 5.5K tokens per request, and the work does not fit in that even after summarizing it. Stopped rather than going round in circles.';
        expect(recoveryFor(message, 0)).toBeUndefined();
        expect(explainError(message)).toMatchObject({ title: 'Sorry, the models free right now are too small for this task', action: 'openKeys' });
    });
});

describe('isLimitFailure', () => {
    it('is true when every model stopped only for limits, which end by themselves', () => {
        expect(isLimitFailure(everyFailed('groq:m (College): groq: rate limit on tokens per day (TPD)', 'gemini:m (Personal): gemini: 503 overloaded'))).toBe(true);
        expect(isLimitFailure(everyFailed("gemini:m (Personal): gemini: rate limit GenerateRequestsPerDayPerProjectPerModel"))).toBe(true);
    });

    it('is false when a key was rejected or the task no longer fits, which waiting cannot fix', () => {
        expect(isLimitFailure(everyFailed('groq:m (College): groq: rate limit on tokens per day (TPD)', 'gemini:m (Personal): gemini: invalid API key (401)'))).toBe(false);
        expect(isLimitFailure('The conversation (~900000 tokens) is larger than any configured model accepts (128000).')).toBe(false);
        expect(isLimitFailure('Stopped: the same error came back 3 times (missing module).')).toBe(false);
    });
});

describe('afterTokenLimit', () => {
    it('goes on by itself while a task makes progress, the way the PackLight pauses would have gone', () => {
        // The real chat's five pauses: 3 files changed, then none, 1 file, then none twice (the page-check loop).
        expect(afterTokenLimit({ worked: true, files: 3 }, 0)).toEqual({ resume: true, why: 'it changed 3 files in that part, so it is making progress' });
        expect(afterTokenLimit({ worked: false, files: 0 }, 1)).toMatchObject({ resume: false, note: expect.stringContaining('changed no files and passed no check') });
        expect(afterTokenLimit({ worked: true, files: 1 }, 1)).toEqual({ resume: true, why: 'it changed 1 file in that part, so it is making progress' });
        // A check that passed is progress too.
        expect(afterTokenLimit({ worked: true, files: 0 }, 0)).toEqual({ resume: true, why: 'it is making progress' });
    });

    it('keeps going while it makes progress, up to ten continues, and then says it is not finished (22 Nov: stopped after three, it looked done)', () => {
        expect(afterTokenLimit({ worked: true, files: 2 }, 3)).toMatchObject({ resume: true });
        expect(afterTokenLimit({ worked: true, files: 2 }, 9)).toMatchObject({ resume: true });
        expect(afterTokenLimit({ worked: true, files: 2 }, 10)).toMatchObject({ resume: false, note: expect.stringMatching(/^Not finished yet\. It went on by itself 10 times/) });
        expect(afterTokenLimit({ worked: false, files: 0 }, 0)).toMatchObject({ resume: false, note: expect.stringMatching(/^Not finished yet\./) });
    });
});
