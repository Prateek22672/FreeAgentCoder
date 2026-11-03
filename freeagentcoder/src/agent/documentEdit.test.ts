import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { documentPaths, documentsNamed, documentUnderstanding, editsADocument, fileBeingChanged, keepOriginals, opensADocument, pagesMeant, picturesNamed, pickDocument, workingDocuments, workingFilesBlock } from './documentEdit';

const folders: string[] = [];
function folder(files: string[]): string {
    const root = mkdtempSync(path.join(tmpdir(), 'docedit-'));
    folders.push(root);
    for (const file of files) {
        mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        writeFileSync(path.join(root, file), `contents of ${file}`);
    }
    return root;
}
afterEach(() => {
    for (const root of folders.splice(0)) {
        rmSync(root, { recursive: true, force: true });
    }
});

describe('the files a message names', () => {
    it('reads the paths a real person wrote, spaces and all', () => {
        const typed = 'no delete what you have done, edit inside this C:\\Users\\Maya\\py\\gitam\\Report_DRAFT_v2.docx  on the last of  the doc add this(C:\\Users\\Maya\\py\\gitam\\Updated Report_Template_CSE.docx) to it';
        expect(documentPaths(typed)).toEqual(['C:\\Users\\Maya\\py\\gitam\\Report_DRAFT_v2.docx', 'C:\\Users\\Maya\\py\\gitam\\Updated Report_Template_CSE.docx']);
        expect(documentPaths('"C:\\a\\final report.docx" create')).toEqual(['C:\\a\\final report.docx']);
        expect(documentPaths('saved at c:/Users/Maya/py/gitam/final report.pdf (2.4 MB)')).toEqual(['c:/Users/Maya/py/gitam/final report.pdf']);
        expect(documentPaths('open report.docx and gitam/notes.pdf')).toEqual(['report.docx', 'gitam/notes.pdf']);
        expect(documentPaths('build_final_report.py and 2nd.png')).toEqual([]);
    });

    it('keeps only what is really there', async () => {
        const root = folder(['report.docx']);
        expect(await documentsNamed('edit report.docx and ghost.docx', root)).toEqual([path.join(root, 'report.docx')]);
    });
});

describe('the files a chat is working on', () => {
    it('finds what was named, and what a reply says a script made, newest first', async () => {
        const root = folder(['gitam/report.docx', 'gitam/final report.docx']);
        const chat = [
            { type: 'turnStart', turnId: 'a', prompt: `"${path.join(root, 'gitam/report.docx')}" replace the images` },
            { type: 'assistant', turnId: 'a', content: `Done! Saved as ${path.join(root, 'gitam/final report.docx')}` },
            { type: 'turnEnd', turnId: 'a', files: [{ path: 'gitam/build_final_report.py' }] },
        ];
        expect(await workingDocuments(chat, root)).toEqual([path.join(root, 'gitam/final report.docx'), path.join(root, 'gitam/report.docx')]);
    });

    it('can look at the latest work alone, skipping greetings', async () => {
        const root = folder(['old.docx', 'new.docx']);
        const chat = [
            { type: 'turnStart', turnId: 'a', prompt: `edit ${path.join(root, 'old.docx')}` },
            { type: 'turnStart', turnId: 'b', prompt: `edit ${path.join(root, 'new.docx')}` },
            { type: 'turnStart', turnId: 'c', prompt: 'thanks', quiet: true },
        ];
        expect(await workingDocuments(chat, root, { lastTurnOnly: true })).toEqual([path.join(root, 'new.docx')]);
    });

    it('never counts the copies it kept', async () => {
        const root = folder(['.freeagentcoder/originals/c/report.docx']);
        const chat = [{ type: 'assistant', turnId: 'a', content: `kept at ${path.join(root, '.freeagentcoder/originals/c/report.docx')}` }];
        expect(await workingDocuments(chat, root)).toEqual([]);
    });
});

describe('changing a file, or making a new one', () => {
    const named = ['C:\\a\\report.docx'];
    const working = ['C:\\a\\final report.docx'];

    it('takes the real requests as changes to the file', () => {
        expect(editsADocument('"C:\\a\\report.docx" create a new docx with name as final report and reeplace the 2nd and 3rd image with this', named, [])).toBe(true);
        expect(editsADocument('no remove the 2nd and 3rd slide and keep the 2nd image on 2nd slide and 3rd on 3rd slide fast', [], working)).toBe(true);
        expect(editsADocument('edit inside this report.docx on the last of the doc add the last 4 slides from template.docx', named, [])).toBe(true);
        expect(editsADocument('genrate as  pdf', [], working)).toBe(true);
        expect(editsADocument('create a new in pdf format this report.docx', named, [])).toBe(true);
        expect(editsADocument('give a new docx with only the last 4 slides only in this docx', named, [])).toBe(true);
    });

    it('leaves making something new alone', () => {
        expect(editsADocument('make a deck about report.docx', named, [])).toBe(false);
        expect(editsADocument('create a presentation on AI and add images', [], working)).toBe(false);
        expect(editsADocument('write a report on our sales and add charts', [], working)).toBe(false);
    });

    it('needs a file to change', () => {
        expect(editsADocument('fix the login button', [], [])).toBe(false);
        expect(editsADocument('add a contact page to the site', [], [])).toBe(false);
        expect(editsADocument('what does it say on the first page', named, [])).toBe(false);
    });
});

describe('opening a file', () => {
    it('knows the ways people ask', () => {
        for (const ask of ['open it', 'open the doc', 'please open the report', 'open the docx with the last 4 slides', 'open this file - Thought for 1s Done!', 'open C:\\a\\final report.pdf', 'open final report.docx']) {
            expect(opensADocument(ask), ask).toBe(true);
        }
        for (const ask of ['open the link', 'open the site', 'run it', 'open a pull request']) {
            expect(opensADocument(ask), ask).toBe(false);
        }
    });

    it('picks the one meant, by its name and kind, else the newest', () => {
        const docs = ['C:\\a\\Last_4_Slides_Content.docx', 'C:\\a\\final report.pdf', 'C:\\a\\final report.docx'];
        expect(pickDocument('open it', docs)).toBe(docs[0]);
        expect(pickDocument('open the pdf', docs)).toBe(docs[1]);
        expect(pickDocument('open the docx with the last 4 slides', docs)).toBe(docs[0]);
        expect(pickDocument('open the final report docx', docs)).toBe(docs[2]);
        expect(pickDocument('open it', [])).toBeUndefined();
    });
});

describe('which pages a message means', () => {
    const real = 'edit inside this report.docx  on the last of  the doc add the last 4 slides from this (template.docx) to it and give\n\nand on the 2nd and 3rd slide remove it and keep the 2nd.png on 2nd slide\nand 3rd slide 3rd.png';

    it('reads the numbers from the real message, not "last 4", and not the pictures\' names', () => {
        expect(pagesMeant(real)).toEqual([2, 3]);
        expect(pagesMeant('replace slide 5 with this')).toEqual([5]);
        expect(pagesMeant('remove pages 7')).toEqual([7]);
        expect(pagesMeant('remove the 2nd, 3rd and 4th page')).toEqual([2, 3, 4]);
        expect(pagesMeant('add the last 4 slides from template.docx')).toEqual([]);
        expect(pagesMeant('use 2nd.png and 3rd.png')).toEqual([]);
    });

    it('counts within what is added only when the person says so', () => {
        expect(pagesMeant('add 4 pages from b.docx, and on the 2nd of those pages put this')).toEqual([]);
    });

    it('knows the file changed from the file things come from', () => {
        const files = ['C:\\a\\report.docx', 'C:\\a\\template.docx'];
        expect(fileBeingChanged(real, files)).toBe(files[0]);
        expect(fileBeingChanged('add the last 4 pages from template.docx to report.docx', files)).toBe(files[0]);
        expect(fileBeingChanged('genrate as pdf', ['C:\\a\\final.docx'])).toBe('C:\\a\\final.docx');
    });

    it('pairs each page with its picture, and says which action that is', () => {
        expect(picturesNamed(real)).toEqual(['2nd.png', '3rd.png']);
        expect(picturesNamed('keep C:\\My Files\\a b.PNG and photo.jpeg')).toEqual(['a b.PNG', 'photo.jpeg']);
        const block = workingFilesBlock(['C:\\a\\report.docx'], new Map(), real);
        expect(block).toContain('page 2 is 2nd.png, page 3 is 3rd.png');
        expect(block).toContain('replace_page_with_image');
        expect(workingFilesBlock(['C:\\a\\report.docx'], new Map(), 'remove the 2nd and 3rd page')).not.toContain('replace_page_with_image');
    });

    it('finds the pictures in earlier messages, as the real chat named them', () => {
        const block = workingFilesBlock(['C:\\a\\report.docx'], new Map(), 'no remove the 2nd and 3rd slide and keep the 2nd image on 2nd slide and 3rd on 3rd slide fast', 'replace the images with C:\\a\\2nd.png C:\\a\\3rd.png');
        expect(block).toContain('page 2 is 2nd.png, page 3 is 3rd.png');
    });

    it('keeps the file changed ahead of the file things came from, in later messages', async () => {
        const root = folder(['report.docx', 'template.docx']);
        const chat = [{ type: 'turnStart', turnId: 'a', prompt: `edit ${path.join(root, 'report.docx')} and add pages from ${path.join(root, 'template.docx')}` }];
        const files = await workingDocuments(chat, root);
        expect(files[0]).toBe(path.join(root, 'report.docx'));
        expect(fileBeingChanged('genrate as  pdf', files)).toBe(path.join(root, 'report.docx'));
    });

    it('says so to the person and to the agent', () => {
        const files = ['C:\\a\\report.docx', 'C:\\a\\template.docx'];
        expect(documentUnderstanding(real, files)).toBe('Understood: changing report.docx, where pages 2 and 3 are counted from the start of that file.');
        const block = workingFilesBlock(files, new Map(), real);
        expect(block).toContain('The file being changed is C:\\a\\report.docx.');
        expect(block).toContain('pages 2 and 3 of report.docx exactly as it is now');
    });
});

describe('keeping the original', () => {
    it('keeps the first copy in a chat, and never a later one', async () => {
        const root = folder(['report.docx']);
        const file = path.join(root, 'report.docx');
        const first = await keepOriginals(root, 'chat-1', [file]);
        const copy = first.get(file)!;
        expect(readFileSync(copy, 'utf8')).toBe('contents of report.docx');
        writeFileSync(file, 'changed by a script');
        await keepOriginals(root, 'chat-1', [file]);
        expect(readFileSync(copy, 'utf8')).toBe('contents of report.docx');
        expect(readFileSync((await keepOriginals(root, 'chat-2', [file])).get(file)!, 'utf8')).toBe('changed by a script');
    });

    it('tells the agent where it is', async () => {
        const block = workingFilesBlock(['C:\\a\\report.docx'], new Map([['C:\\a\\report.docx', 'C:\\kept\\report.docx']]));
        expect(block).toContain('C:\\kept\\report.docx');
        expect(block).toContain('a "slide" is a page');
    });
});
