import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isAboutFreeAgentCoder, productNotes, selfReport, selfSystem } from './selfHelp';

const key = (over: Record<string, unknown> = {}) => ({
    id: 'k1',
    provider: 'gemini',
    providerLabel: 'Google Gemini',
    label: 'Personal',
    last4: 'x4Qa',
    source: 'extension',
    enabled: true,
    status: 'active',
    today: { requests: 12, errors: 0, inputTokens: 300_000, outputTokens: 40_000 },
    month: { requests: 200, errors: 2, inputTokens: 3_000_000, outputTokens: 400_000 },
    window: { requests: 12, errors: 0, inputTokens: 300_000, outputTokens: 40_000 },
    ...over,
});

const settings = (keys: unknown[]) =>
    ({
        mode: 'auto-edit',
        model: 'auto',
        fyx: true,
        keys,
        usableKeys: keys.filter((k) => (k as { status: string }).status === 'active').length,
        usage: { today: { requests: 40, errors: 1, inputTokens: 900_000, outputTokens: 100_000 }, month: { requests: 600, errors: 3, inputTokens: 9_000_000, outputTokens: 900_000 } },
        capacity: [{ label: 'Groq', rateLimitsToday: 3 }],
        warnings: ['Groq is close to its daily limit.'],
        suggestions: [{ id: 'nvidia', level: 'tip', title: 'Add a free NVIDIA key', detail: 'It doubles your deep-task capacity.' }],
        overview: {
            promptsLeft: { value: 30, atLeast: true, requestsPerPrompt: 9, basis: 'from Groq’s reported daily limit and your 9 requests a prompt' },
            efficiency: { tasks: 14, completed: 12, avgTokens: 61_000, avgRequests: 9, avgDurationMs: 90_000, recoveries: 1 },
            savings: { usdToday: 0.4, usd30d: 6.25, tokens30d: 9_900_000, basis: 'priced as Claude Sonnet' },
            features: [{ id: 'fyx', label: 'Fyx', description: '', on: true }, { id: 'learning', label: 'Learning', description: '', on: false }],
        },
        about: { version: '0.6.2', built: '2026-10-18T10:00:00Z', vscode: '1.105.0' },
    }) as never;

describe('questions about FreeAgentCoder and your setup', () => {
    it('recognises them, and leaves project work and general questions alone', () => {
        for (const yes of [
            'How many prompts do I have left today?',
            'which key should I add next?',
            'why did you stop?',
            'What is CROCS Security?',
            'is the free trial still on for me',
            'which model are you using',
            'how many tokens have I used today',
        ]) {
            expect(isAboutFreeAgentCoder(yes), yes).toBe(true);
        }
        for (const no of ['Add an API key field to my settings page', 'What is the difference between REST and GraphQL?', 'fix the login bug', 'how do I hash a password in node']) {
            expect(isAboutFreeAgentCoder(no), no).toBe(false);
        }
    });

    it('gives the model the real numbers Settings shows, never a key', () => {
        const report = selfReport({
            settings: settings([key(), key({ id: 'k2', provider: 'groq', providerLabel: 'Groq', label: 'Fast', last4: '9TbW', status: 'cooldown', cooldownUntil: Date.UTC(2026, 9, 19, 14, 5) })]),
            logs: [{ id: 'l1', at: Date.UTC(2026, 9, 19, 12, 0), kind: 'provider', source: 'groq', message: 'Rate limit reached for requests per day', recovered: true, count: 2 }],
            trial: { on: true, bonusClaimed: false },
            now: Date.UTC(2026, 9, 19, 13, 0),
        });
        expect(report).toContain('Google Gemini "Personal" (…x4Qa): working; today 12 requests, 340,000 tokens');
        expect(report).toContain('Groq "Fast" (…9TbW): resting after a limit until 14:05 UTC');
        expect(report).toContain('Prompts left today: at least 30');
        expect(report).toContain('Add a free NVIDIA key');
        expect(report).toContain('Features turned off: Learning');
        expect(report).toContain('12:00 UTC · groq: Rate limit reached for requests per day (recovered on its own) ×2');
        expect(report).toContain('Free trial: on, as the backup after your own keys');
    });

    it('finds the README section that answers how something works', () => {
        const readme = readFileSync(path.resolve(__dirname, '../../README.md'), 'utf8');
        const notes = productNotes(readme, 'What is CROCS Security and what stays on my computer?');
        expect(notes).toMatch(/^## .*CROCS Security/);
        const system = selfSystem('FreeAgentCoder 0.6.2', notes);
        expect(system).toContain('<your_setup>');
        expect(system).toContain('Never ask for an API key in the chat');
    });
});
