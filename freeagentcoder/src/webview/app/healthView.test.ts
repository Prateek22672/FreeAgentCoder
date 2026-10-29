import { describe, expect, it } from 'vitest';
import type { HealthEntry, RoleHealth } from '../../shared/protocol';
import { byProvider, healthSummary, keepTogether, plainError } from './healthView';

const QUOTA = 'rate limit: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits.';
const BUSY = 'server: This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.';
const now = Date.now();

function entry(provider: string, model: string, keyId: string, over: Partial<HealthEntry> = {}): HealthEntry {
    const label = { gemini: 'Gemini', groq: 'Groq', nvidia: 'NVIDIA', cohere: 'Cohere' }[provider] ?? provider;
    return { keyId, keyLabel: keyId, provider, providerLabel: label, model, status: 'untested', calls: 0, failures: 0, ...over };
}

const resting = { status: 'exhausted' as const, statusDetail: 'Daily limit used · checked again in 16h 46m', calls: 1, failures: 1, lastError: QUOTA, lastErrorAt: now - 780_000 };

// The page as the user had it on 2026-10-28: every Gemini key at its daily limit, NVIDIA, Groq and Cohere answering.
const complex = [
    entry('gemini', 'gemini-3.8-flash', 'g', { ...resting, lastError: BUSY }),
    entry('gemini', 'gemini-3.6-flash', 'g', resting),
    entry('nvidia', 'nvidia/nemotron-3-ultra-550b-a55b', 'n', { status: 'healthy', calls: 23, failures: 3, avgLatencyMs: 11_900, lastOkAt: now - 60_000 }),
    entry('nvidia', 'z-ai/glm-5.3', 'n', { status: 'healthy', calls: 1, failures: 1, lastError: 'network: no reply from the model in 24s', lastErrorAt: now - 600_000 }),
    entry('groq', 'openai/gpt-oss-120b', 'aa', { status: 'healthy', calls: 1, failures: 1, lastError: BUSY, lastErrorAt: now - 600_000 }),
    entry('groq', 'qwen/qwen3.8-27b', 'aa'),
    entry('cohere', 'command-a-plus-05-2026', 'ch2', { status: 'healthy', calls: 6, failures: 0, avgLatencyMs: 6_100, lastOkAt: now - 120_000 }),
    entry('cohere', 'command-a-plus-05-2026', 'ch3'),
];

const role = (id: RoleHealth['id'], label: string, entries: HealthEntry[], status: RoleHealth['status']): RoleHealth => ({ id, label, description: '', entries, status });

describe('the Health page', () => {
    it('says provider errors in plain words', () => {
        expect(plainError(QUOTA)).toBe('its free limit was used up');
        expect(plainError(BUSY)).toBe('the provider was busy');
        expect(plainError('network: no reply from the model in 24s')).toBe('no answer in 24 s');
        expect(plainError('HTTP 401: invalid api key')).toBe('the key was rejected');
        expect(plainError('server: The tool call was not valid JSON. More text here.')).toBe('The tool call was not valid JSON.');
    });

    it('keeps a time on one line', () => {
        expect(keepTogether('checked again in 16h 46m · no answer in 24 s')).toBe('checked again in 16h 46m · no answer in 24 s');
    });

    it('gives each job one line per provider, in the order it tries them, never "healthy" beside a failure', () => {
        const lines = byProvider(complex);
        expect(lines.map((l) => [l.label, l.state, l.keys, l.models])).toEqual([
            ['Gemini', 'waiting', 1, 2],
            ['NVIDIA', 'working', 1, 2],
            ['Groq', 'ready', 1, 2],
            ['Cohere', 'working', 2, 1],
        ]);
        expect(lines[0]!.detail).toBe('Daily limit used · checked again in 16h 46m');
        expect(lines[1]!.detail).toBe('Answering · 11.9s average');
        expect(lines[2]!.detail).toBe('Ready · its last try failed: the provider was busy');
    });

    it('starts with what works right now, and what the rest waits for', () => {
        const pdf = [entry('gemini', 'gemini-3.8-flash', 'g', resting)];
        const roles = [
            role('quick', 'Quick tasks', complex.slice(2), 'degraded'),
            role('complex', 'Complex tasks', complex, 'degraded'),
            role('vision', 'Screenshot reader', pdf, 'down'),
            role('documents', 'Scanned PDF reader', pdf, 'down'),
            role('learning', 'Lesson writer', complex.slice(2), 'degraded'),
        ];
        expect(healthSummary(roles)).toBe(
            'Quick tasks, complex tasks and the lesson writer work right now. The screenshot reader and the scanned PDF reader are paused until Gemini is free again (daily limit used · checked again in 16h 46m).',
        );
        expect(healthSummary(roles.slice(0, 2))).toMatch(/^Everything works right now\. Some keys are resting/);
        expect(healthSummary([role('quick', 'Quick tasks', [], 'unconfigured')])).toMatch(/^Nothing is set up yet/);
    });
});
