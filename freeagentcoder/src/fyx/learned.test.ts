import { describe, expect, it } from 'vitest';
import { LearnedCommands } from './learned';

function memento() {
    const store = new Map<string, unknown>();
    return { get: <T>(key: string, fallback: T) => (store.has(key) ? (store.get(key) as T) : fallback), update: async (key: string, value: unknown) => void store.set(key, value) };
}

describe('LearnedCommands', () => {
    it('lists what was learned, newest first, and forgets one', async () => {
        const learned = new LearnedCommands(memento());
        await learned.learn('run the website', 'npm run dev');
        await new Promise((r) => setTimeout(r, 2));
        await learned.learn('zip the homes folder', 'tar -a -c -f homes.zip homes');
        expect(learned.list().map((l) => l.command)).toEqual(['tar -a -c -f homes.zip homes', 'npm run dev']);
        expect(await learned.forgetKey('run the website')).toBe(true);
        expect(learned.list()).toHaveLength(1);
        expect(learned.plan('run the website')).toBeUndefined();
    });
});

describe('carrying on is never a chore', () => {
    it('never learns Continue, so the button always reaches the agent', async () => {
        const { worthLearning } = await import('./learned');
        for (const prompt of ['Continue where you left off.', 'please continue with this', 'carry on now', 'keep going please', 'try again', 'go ahead with it']) {
            expect(worthLearning(prompt, 'npm run build')).toBe(false);
        }
        expect(worthLearning('continuous integration status', 'gh run list')).toBe(true);
    });

    it('ignores what an earlier version already learned, and what the site shares', async () => {
        const { sharedChore } = await import('./learned');
        const saved = memento();
        await saved.update('freeagentcoder.fyx.learned', { 'continue where you left off.': { command: 'cd client && npx tsc --noEmit', uses: 3, learnedAt: 1, lastUsed: 1 } });
        expect(new LearnedCommands(saved).plan('Continue where you left off.')).toBeUndefined();
        expect(sharedChore('Continue where you left off.', [{ pattern: 'continue where you left off.', command: 'npm start' }])).toBeUndefined();
    });
});

describe('a request that only means something in its chat', () => {
    it('is never replayed, including what an earlier version learned', async () => {
        const { worthLearning } = await import('./learned');
        for (const prompt of ['open it', 'open this file', 'run that again', 'zip them please']) {
            expect(worthLearning(prompt, 'start report.docx'), prompt).toBe(false);
        }
        const saved = memento();
        await saved.update('freeagentcoder.fyx.learned', { 'open it': { command: 'start "" "C:/a/old.docx"', uses: 2, learnedAt: 1, lastUsed: 1 } });
        expect(new LearnedCommands(saved).plan('open it')).toBeUndefined();
    });
});

describe('worthLearning', () => {
    it('learns a zip but never a forced or deleting command', async () => {
        const { worthLearning } = await import('./learned');
        expect(worthLearning('zip the homes folder', 'tar -a -c -f homes.zip homes')).toBe(true);
        expect(worthLearning('push my branch', 'git push -f origin main')).toBe(false);
        expect(worthLearning('clean the build', 'rm -rf dist')).toBe(false);
    });
});

describe('sharedChore', () => {
    it('fills an approved pattern from the request, and never runs a risky command', async () => {
        const { sharedChore } = await import('./learned');
        const patterns = [
            { pattern: 'zip the {name} folder', command: 'tar -a -c -f {name}.zip {name}' },
            { pattern: 'clean {name}', command: 'rm -rf {name}' },
        ];
        expect(sharedChore('zip the reports folder', patterns)?.steps[0]?.command).toBe('tar -a -c -f reports.zip reports');
        expect(sharedChore('clean dist', patterns)).toBeUndefined();
        expect(sharedChore('zip everything', patterns)).toBeUndefined();
    });
});

describe('requests that are not chores (a real chat learned a presentation as mkdir)', () => {
    it('never learns or replays a request to make something, or a command that only prepares', async () => {
        const { worthLearning } = await import('./learned');
        expect(worthLearning('create a ppt presentation on "is AI an advantage or a disadvantage for humans"', 'mkdir -p /c/Users/Lenovo/OneDrive/Desktop/py')).toBe(false);
        expect(worthLearning('build a landing page for my bakery', 'npx create-vite bakery')).toBe(false);
        expect(worthLearning('set up the folders', 'mkdir -p src lib')).toBe(false);
        expect(worthLearning('run the website', 'npm run dev')).toBe(true);
    });

    it('ignores a bad shortcut saved before this rule', () => {
        const saved = { 'create a ppt presentation on ai': { command: 'mkdir -p /c/py', uses: 1, learnedAt: 0, lastUsed: 0 } };
        const learned = new LearnedCommands({ get: <T,>() => saved as T, update: async () => undefined });
        expect(learned.plan('create a ppt presentation on ai')).toBeUndefined();
    });
});
