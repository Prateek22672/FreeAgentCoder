import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { grade } from './grade';
import type { ReleaseResult } from './job';
import type { Scenario } from './scenarios';

const result: ReleaseResult = { runId: 'r', scenario: 'look', version: '0.7.0', turns: [], transcript: '', approvals: [], timedOut: false };
const scenario = (prompt: string): Scenario => ({ id: 'look', title: 'look', prompts: [prompt], graders: [{ type: 'look', label: 'look' }] }) as unknown as Scenario;

function project(files: Record<string, string>): string {
    const root = mkdtempSync(path.join(tmpdir(), 'fac-look-'));
    for (const [name, text] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
        writeFileSync(path.join(root, name), text);
    }
    return root;
}

describe('the look check: made for the app, not a stock template (the owner, 28 Nov)', () => {
    it('fails emoji in the screens and Tailwind stock blue on a slate page, saying where', async () => {
        const root = project({
            'src/pages/Home.tsx': '<main className="bg-slate-50"><h1>🐶 Today</h1><button className="bg-blue-600 text-white">Book</button><a className="text-blue-600">x</a><div className="border-blue-600" /></main>',
            'node_modules/x/index.tsx': '<p>🎉</p>',
        });
        const [check] = (await grade({ root, scenario: scenario('A booking app for my pet salon'), result, shots: path.join(root, 'shots') })).checks;
        expect(check?.passed).toBe(false);
        expect(check?.detail).toContain('emoji in src/pages/Home.tsx (🐶)');
        expect(check?.detail).toContain("Tailwind's stock blue");
    });

    it('passes a kit-built screen, and blue the person asked for', async () => {
        const kit = project({ 'src/pages/Home.tsx': '<main className="bg-bg"><h1 className="font-display text-ink">Today</h1><button className="bg-accent text-on-accent">Book</button></main>' });
        expect((await grade({ root: kit, scenario: scenario('A booking app for my pet salon'), result, shots: path.join(kit, 'shots') })).checks[0]?.passed).toBe(true);
        const blue = project({ 'src/App.jsx': '<button className="bg-blue-600">a</button><b className="text-blue-700">b</b><i className="border-blue-600">c</i>' });
        expect((await grade({ root: blue, scenario: scenario('Keep the look simple: royal blue and white, no emojis.'), result, shots: path.join(blue, 'shots') })).checks[0]?.passed).toBe(true);
    });
});
