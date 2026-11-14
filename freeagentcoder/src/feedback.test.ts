import { describe, expect, it } from 'vitest';
import { ISSUES, reportUrl } from './feedback';

const params = (url: string) => new URL(url).searchParams;

describe('reporting a problem', () => {
    it('opens a filled-in GitHub issue with the version, editor and system', () => {
        const url = reportUrl({ version: '0.6.9', vscode: '1.106.0', platform: 'win32 x64' });
        expect(url.startsWith(`${ISSUES}?`)).toBe(true);
        expect(params(url).get('body')).toContain('FreeAgentCoder 0.6.9 · VS Code 1.106.0 · win32 x64');
        expect(params(url).get('labels')).toBe('feedback');
        expect(params(url).get('title')).toBeNull();
    });

    it('carries an error in its own words, with secrets hidden and never too long', () => {
        const url = reportUrl({ version: '0.6.9', vscode: '1.106.0', platform: 'linux', title: 'Every model failed', details: `Groq: 401 for key gsk_${'a'.repeat(48)}\n${'x'.repeat(5_000)}` });
        const body = params(url).get('body')!;
        expect(params(url).get('title')).toBe('Every model failed');
        expect(params(url).get('labels')).toBe('bug');
        expect(body).toContain('Groq: 401');
        expect(body).not.toContain('a'.repeat(48));
        expect(url.length).toBeLessThan(4_000);
    });
});
