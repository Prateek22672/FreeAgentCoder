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
