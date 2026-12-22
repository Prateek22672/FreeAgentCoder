import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { answerTo, firstQuestion, projectsIn } from './clarify';

const folders: string[] = [];
function folder(files: string[]): string {
    const root = mkdtempSync(path.join(tmpdir(), 'clarify-'));
    folders.push(root);
    for (const file of files) {
        mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        writeFileSync(path.join(root, file), '{}');
    }
    return root;
}
afterEach(() => {
    for (const root of folders.splice(0)) {
        rmSync(root, { recursive: true, force: true });
    }
});

describe('the projects in a folder', () => {
    it('finds them a few folders down, as the real chat had them', async () => {
        const root = folder(['new2/package.json', 'new2/client/package.json', 'new2/server/package.json', 'pack6/brightsmile-dental/package.json']);
        expect((await projectsIn(root)).sort()).toEqual(['new2', 'pack6/brightsmile-dental']);
    });

    it('calls a folder that is a project one project, whatever it holds', async () => {
        expect(await projectsIn(folder(['package.json', 'client/package.json', 'server/package.json']))).toEqual([]);
    });

    it('calls client and server with nothing above them one app', async () => {
        expect(await projectsIn(folder(['client/package.json', 'server/package.json']))).toEqual([]);
        expect(await projectsIn(folder(['notes/client/package.json', 'notes/server/package.json']))).toEqual(['notes']);
    });

    it('never looks inside what an install made', async () => {
        expect(await projectsIn(folder(['node_modules/a/package.json', 'node_modules/b/package.json']))).toEqual([]);
    });
});

describe('asking first', () => {
    const two = ['new2', 'pack6/brightsmile-dental'];

    it('asks which project, with a choice for each and for both', () => {
        const asked = firstQuestion('improve and run it', two)!;
        expect(asked.question).toContain('2 projects');
        expect(asked.choices.map((c) => c.label)).toEqual(['new2', 'brightsmile-dental', 'Both']);
        expect(asked.choices[1]!.prompt).toBe('improve and run it (in pack6/brightsmile-dental)');
    });

    it('then asks what to improve, once the project is known', () => {
        const asked = firstQuestion('improve and run it (in new2)', two)!;
        expect(asked.question).toContain('improve');
        expect(asked.choices.at(-1)!.label).toBe('You pick');
        expect(firstQuestion(asked.choices[0]!.prompt, two)).toBeUndefined();
    });

    it('asks what to improve in a single project too', () => {
        for (const prompt of ['improve it', 'make it better', 'optimize this', 'please improve the app and run it', 'Improve this project.']) {
            expect(firstQuestion(prompt, [])?.question, prompt).toContain('improve');
        }
    });

    it('asks which one for other requests about "it"', () => {
        for (const prompt of ['run it', 'start the server', 'test this', 'deploy the app', 'fix it']) {
            expect(firstQuestion(prompt, two)?.question, prompt).toContain('Which one');
        }
    });

    it('leaves clear requests alone, however short or badly typed', () => {
        const clear = [
            'make a landing page for my bakery',
            'create a new portfolio site',
            'craete a portfolio websiet for me. I am Asha Rao',
            'run new2',
            'improve brightsmile-dental',
            'run both of them',
            'improve all of it',
            'fix the login bug',
            'what does this project do',
            'zip this project',
            'improve the login form so errors show under each field',
            'fix the bug where the save button in the settings page does nothing after you sign in',
        ];
        for (const prompt of clear) {
            expect(firstQuestion(prompt, two), prompt).toBeUndefined();
        }
    });

    it('does not ask which one when there is only one', () => {
        expect(firstQuestion('run it', [])).toBeUndefined();
        expect(firstQuestion('fix it', ['shop'])).toBeUndefined();
    });

    it('asks whether to keep a site\'s look or give it a new one, when the request does not say (21 Dec)', () => {
        const asked = firstQuestion('improve the UI of my website, make it aesthetic', [], true)!;
        expect(asked.question).toContain('new look');
        expect(asked.choices.map((c) => c.label)).toEqual(['Polish my design', 'A new look (early test)']);
        // Either answer is a request that is not asked again.
        for (const choice of asked.choices) {
            expect(firstQuestion(choice.prompt, [], true), choice.prompt).toBeUndefined();
        }
        for (const said of [
            'give my website a completely new look with different colours and fonts',
            'improve the UI of my website but keep my colours and fonts',
            'add smooth scrolling and blur-in animations to my website',
            'improve the UI of my website, just do it',
        ]) {
            expect(firstQuestion(said, [], true), said).toBeUndefined();
        }
        // Where no site is yet, a better look is part of a new build: nothing to keep.
        expect(firstQuestion('improve the UI of my website, make it aesthetic', [])).toBeUndefined();
    });
});

describe('the answer', () => {
    const pending = { prompt: 'improve and run it', ...firstQuestion('improve and run it', ['new2', 'pack6/dental'])! };

    it('takes a pressed choice, or its name typed', () => {
        expect(answerTo('improve and run it (in new2)', pending)).toEqual({ prompt: 'improve and run it (in new2)', choice: true });
        expect(answerTo('new2', pending)?.prompt).toBe('improve and run it (in new2)');
        expect(answerTo('Both.', pending)?.prompt).toContain('both: new2, pack6/dental');
        expect(answerTo('pack6/dental', pending)?.prompt).toBe('improve and run it (in pack6/dental)');
    });

    it('takes a short answer in the person\'s own words, and does not ask again', () => {
        expect(answerTo('the finance one', pending)).toEqual({ prompt: 'improve and run it (the finance one)', choice: false });
    });

    it('treats a long message as a new request', () => {
        expect(answerTo('actually build me a new landing page for my bakery in Pune please', pending)).toBeUndefined();
    });
});

describe('"grill me": what to build, asked before a build that does not say', () => {
    it('asks whether to build just the product or the complete app, with the usual answer picked', async () => {
        const { grillFor, SCOPE } = await import('./clarify');
        const habit = grillFor('make me a habit tracker app');
        expect(habit?.questions.map((q) => q.id)).toEqual(['scope', 'first', 'look']);
        expect(habit?.questions[0]!.choices).toEqual(SCOPE);
        expect(habit?.questions[0]!.choices[habit.questions[0]!.pick]).toMatch(/^Just the product/);
        expect(habit?.questions[1]!.choices[0]).toBe('Daily check-offs with streaks');
        // A shop is for many people: the complete app is the usual answer.
        const shop = grillFor('build an online shop');
        expect(shop?.questions[0]!.choices[shop.questions[0]!.pick]).toMatch(/^The complete full-stack app/);
    });

    it('asks only what to build when the request is long or lists its features (the owner, 14 Nov)', async () => {
        const { grillFor } = await import('./clarify');
        const listed = grillFor('build a habit tracker with streaks, reminders and charts');
        expect(listed?.questions.map((q) => q.id)).toEqual(['scope']);
        expect(listed?.intro).toMatch(/^One quick choice/);
        const long = grillFor('Create a jewellery shop billing tool where I pick products by category, add them to a bill with a discount and 3% GST, and the stock goes down when the bill is done');
        expect(long?.questions.map((q) => q.id)).toEqual(['scope']);
    });

    it('never asks when the request says what it needs, insists, or is not an app', async () => {
        const { grillFor } = await import('./clarify');
        for (const prompt of [
            'build a full stack todo app with login and a MongoDB database and a dark theme and charts of what got done each week, please',
            'Build a full-stack expense tracker with sign-in: each person adds what they spent.',
            'build a habit tracker with no login, just in the browser',
            'just build a habit tracker app',
            'make me a notes app directly, no questions',
            'fix the login bug',
            'make a landing page for my bakery',
            'create a presentation about climate change',
            'improve it',
        ]) {
            expect(grillFor(prompt), prompt).toBeUndefined();
        }
    });

    it('skips what the request already says, and stops for looks alone', async () => {
        const { grillFor } = await import('./clarify');
        expect(grillFor('build a notes app with login')?.questions.map((q) => q.id)).toEqual(['first', 'look']);
        expect(grillFor('build a full stack app with login')).toBeUndefined();
    });

    it('sends the answers with the request, and the words pick the right recipe', async () => {
        const { grillFor, withAnswers } = await import('./clarify');
        const { choosePlaybooks } = await import('./playbooks');
        const grill = grillFor('make me a habit tracker app')!;
        const product = withAnswers('make me a habit tracker app', grill, {});
        expect(product).toBe(
            'make me a habit tracker app\n\nMy answers:\n- What should I build? Just the product: the app itself, ready to use, with its data saved in this browser (no accounts, no server)\n- What matters most in the first version? Daily check-offs with streaks\n- How should it look? You pick a look that suits it',
        );
        const complete = withAnswers('make me a habit tracker app', grill, { scope: 1 });
        expect(choosePlaybooks(product, 'deep', new Set()).map((p) => p.id)).not.toContain('fullstack');
        expect(choosePlaybooks(complete, 'deep', new Set()).map((p) => p.id)).toContain('fullstack');
        expect(grillFor(product)).toBeUndefined();
        expect(grillFor('make me a habit tracker app (you decide)')).toBeUndefined();
    });
});
