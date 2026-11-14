import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { appDir, phaseAgentPrompt, phaseGate, phaseLabel, PHASES, type Exec } from './phases';

const folders: string[] = [];
function app(files: Record<string, string>, under = ''): string {
    const root = mkdtempSync(path.join(tmpdir(), 'phases-'));
    folders.push(root);
    for (const [file, text] of Object.entries(files)) {
        const at = path.join(root, under, file);
        mkdirSync(path.dirname(at), { recursive: true });
        writeFileSync(at, text);
    }
    return root;
}
afterEach(() => {
    for (const folder of folders.splice(0)) {
        rmSync(folder, { recursive: true, force: true });
    }
});

const passes: Exec = async () => ({ ok: true, output: '' });
const fails: Exec = async () => ({ ok: false, output: 'src/index.ts(3,1): error TS2304: Cannot find name "app".' });

describe('the step-by-step builder', () => {
    it('has five steps, each told to do only itself, and a retry gets only its failure', () => {
        expect(PHASES.map((p) => p.id)).toEqual(['contract', 'backend', 'doctor', 'frontend', 'connect']);
        expect(phaseLabel(1)).toBe('Step 2 of 5: the backend');
        const prompt = phaseAgentPrompt('Build a habit tracker.', 0);
        expect(prompt).toContain('## Step 1 of 5: the contract');
        expect(prompt).toContain('Do only this step');
        expect(phaseAgentPrompt('Build it.', 1, 'error TS2304')).toContain('its check failed:\nerror TS2304');
    });

    it('finds the app beside or one folder under the chat’s folder', async () => {
        const here = app({ 'client/package.json': '{}', 'server/package.json': '{}' });
        expect(await appDir(here)).toBe(here);
        const under = app({ 'client/package.json': '{}', 'server/package.json': '{}' }, 'habits');
        expect(await appDir(under)).toBe(path.join(under, 'habits'));
        expect(await appDir(app({ 'index.html': '' }))).toBeUndefined();
    });

    it('lets the contract through only with routes, the shared types, and a compiling server', async () => {
        const base = { 'client/package.json': '{}', 'server/package.json': '{}' };
        expect((await phaseGate('contract', app(base), {}, passes)).detail).toBe('CONTRACT.md is missing.');
        expect((await phaseGate('contract', app({ ...base, 'CONTRACT.md': '# Contract\n## Routes\n' }), {}, passes)).detail).toMatch(/lists no routes/);
        const contract = { ...base, 'CONTRACT.md': '## Routes\n- GET /api/habits: the user’s habits\n' };
        expect((await phaseGate('contract', app(contract), {}, passes)).detail).toMatch(/api\.ts is missing/);
        const whole = { ...contract, 'server/src/shared/api.ts': 'export interface Habit { id: string }' };
        expect(await phaseGate('contract', app(whole), {}, passes)).toEqual({ ok: true, detail: 'the server types compile' });
        const broken = await phaseGate('contract', app(whole), {}, fails);
        expect(broken.ok).toBe(false);
        expect(broken.detail).toContain('TS2304');
    });

    it('decides the API step by its own check_api, and the frontend by a build', async () => {
        const dir = app({ 'client/package.json': '{}', 'server/package.json': '{}' });
        expect((await phaseGate('doctor', dir, { apiOk: true })).ok).toBe(true);
        expect((await phaseGate('doctor', dir, {})).detail).toBe('check_api was not run in this step.');
        expect((await phaseGate('doctor', dir, { apiOk: false })).ok).toBe(false);
        const ran: string[] = [];
        const watch: Exec = async (command, args, cwd) => {
            ran.push(`${command} ${args.join(' ')} @ ${path.basename(cwd)}`);
            return { ok: true, output: '' };
        };
        expect((await phaseGate('frontend', dir, {}, watch)).ok).toBe(true);
        expect(ran).toEqual(['npm run build @ client']);
        expect((await phaseGate('connect', dir, {})).ok).toBe(true);
    });
});
