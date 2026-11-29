import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openTourOnce, TOUR_COMMAND, TOUR_ID, TOUR_SHOWN } from './tour';

/** The extension's folder, where package.json and media/ are. */
const ROOT = path.resolve(__dirname, '../..');

interface Step {
    id: string;
    title: string;
    description: string;
    media: { markdown?: string; image?: string; svg?: string };
    when?: string;
    completionEvents?: string[];
}
const manifest = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    contributes: {
        commands: { command: string }[];
        views: Record<string, { id: string }[]>;
        walkthroughs: { id: string; title: string; steps: Step[] }[];
    };
};
const walkthrough = manifest.contributes.walkthroughs.find((w) => w.id === TOUR_ID)!;
const steps = walkthrough.steps;
const contributed = new Set(manifest.contributes.commands.map((c) => c.command));
/** VS Code's own commands a step may use; add one here when a step does. */
const BUILT_IN = new Set(['workbench.action.files.openFolder', 'workbench.action.openSettings', 'workbench.action.showCommands']);
const views = new Set(Object.values(manifest.contributes.views).flatMap((list) => list.map((v) => v.id)));
const LINK = /\[[^\]]+\]\(command:([\w.]+)[^)]*\)/g;

describe('the Getting started walkthrough', () => {
    it('is the one the command opens, in four or five steps', () => {
        expect(walkthrough.title).toBe('Get started with FreeAgentCoder');
        expect(contributed.has(TOUR_COMMAND)).toBe(true);
        expect(steps.length).toBeGreaterThanOrEqual(4);
        expect(steps.length).toBeLessThanOrEqual(5);
        expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
    });

    it('gives each step one or two short sentences and one button, on a line of its own', () => {
        for (const step of steps) {
            const links = [...step.description.matchAll(LINK)];
            expect(links, step.id).toHaveLength(1);
            const lines = step.description.split('\n');
            // A command link alone on the last line is drawn as a button.
            expect(lines.at(-1), step.id).toMatch(/^\[[^\]]+\]\(command:[\w.]+\)$/);
            const words = lines.slice(0, -1).join(' ');
            expect(words.length, step.id).toBeLessThanOrEqual(160);
            expect(words.match(/[.!?](?=\s|$)/g)?.length ?? 0, step.id).toBeLessThanOrEqual(2);
        }
    });

    it('only runs commands the extension contributes or VS Code has', () => {
        for (const step of steps) {
            const used = [...step.description.matchAll(LINK)].map((m) => m[1]!);
            used.push(...(step.completionEvents ?? []).filter((e) => e.startsWith('onCommand:')).map((e) => e.slice('onCommand:'.length)));
            for (const command of used) {
                expect(contributed.has(command) || BUILT_IN.has(command), `${step.id}: ${command}`).toBe(true);
            }
        }
    });

    it('ticks itself off on views that exist and context keys the extension sets', () => {
        const source = ['src/extension.ts', 'src/controller.ts'].map((file) => readFileSync(path.join(ROOT, file), 'utf8')).join('\n');
        for (const event of steps.flatMap((s) => s.completionEvents ?? [])) {
            if (event.startsWith('onView:')) {
                expect(views.has(event.slice('onView:'.length)), event).toBe(true);
            } else if (event.startsWith('onContext:')) {
                expect(source, event).toContain(`'setContext', '${event.slice('onContext:'.length)}'`);
            }
        }
        expect(steps.every((s) => s.completionEvents?.length)).toBe(true);
    });

    it('has every picture and page it shows, each page three lines and under 400 characters', () => {
        for (const step of steps) {
            const file = step.media.markdown ?? step.media.image ?? step.media.svg;
            expect(file, step.id).toBeDefined();
            expect(existsSync(path.join(ROOT, file!)), file).toBe(true);
            if (step.media.markdown) {
                const text = readFileSync(path.join(ROOT, step.media.markdown), 'utf8');
                expect(text.length, file).toBeLessThan(400);
                expect(text.trim().split('\n').length, file).toBeLessThanOrEqual(3);
            }
        }
    });

    it('ships its pictures and pages in the package (.vscodeignore leaves them in)', () => {
        const glob = (pattern: string) =>
            new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\//g, '\u0000').replace(/\*\*/g, '.*').replace(/\*/g, '[^/]*').replace(/\u0000/g, '(.*/)?')}$`);
        const rules = readFileSync(path.join(ROOT, '.vscodeignore'), 'utf8')
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line && !line.startsWith('#'))
            .map((line) => ({ keep: line.startsWith('!'), match: glob(line.replace(/^!/, '')) }));
        for (const step of steps) {
            const file = (step.media.markdown ?? step.media.image ?? step.media.svg)!;
            let ignored = false;
            for (const rule of rules) {
                if (rule.match.test(file)) {
                    ignored = !rule.keep;
                }
            }
            expect(ignored, file).toBe(false);
        }
    });
});

describe('opening the tour by itself', () => {
    const memory = () => {
        const values = new Map<string, unknown>();
        return { values, get: <T>(key: string) => values.get(key) as T | undefined, update: async (key: string, value: unknown) => void values.set(key, value) };
    };

    it('happens once, on a new install, and never again', async () => {
        const state = memory();
        let opened = 0;
        const open = async () => void opened++;
        expect(await openTourOnce(state, 'new', true, open)).toBe(true);
        expect(state.values.get(TOUR_SHOWN)).toBe(true);
        // A reinstall later counts as new too: the flag keeps it from opening again.
        expect(await openTourOnce(state, 'new', true, open)).toBe(false);
        expect(opened).toBe(1);
    });

    it('never happens after an update, on a plain start, in tests or in a release-check window', async () => {
        const state = memory();
        let opened = 0;
        const open = async () => void opened++;
        expect(await openTourOnce(state, 'update', true, open)).toBe(false);
        expect(await openTourOnce(state, 'same', true, open)).toBe(false);
        // Test and Development mode (the release check runs a copy of the build) are not production.
        expect(await openTourOnce(state, 'new', false, open)).toBe(false);
        expect(opened).toBe(0);
        expect(state.values.has(TOUR_SHOWN)).toBe(false);
    });

    it('is not tried at every start when VS Code could not open it', async () => {
        const state = memory();
        let tries = 0;
        const open = () => {
            tries++;
            return Promise.reject(new Error('no walkthrough here'));
        };
        expect(await openTourOnce(state, 'new', true, open)).toBe(true);
        expect(await openTourOnce(state, 'new', true, open)).toBe(false);
        expect(tries).toBe(1);
    });
});
