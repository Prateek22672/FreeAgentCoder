import { copyFile, mkdir, stat } from 'node:fs/promises';
import * as path from 'node:path';

/**
 * Changing a Word, PowerPoint, Excel or PDF file that already exists. "replace the 2nd and 3rd image in report.docx" was
 * run as building a document, and the same request took one message in Claude and sixteen here: the guide said to write
 * a build script, the required check sent finished work back until one was run, a follow-up was read as a new deck, and
 * nothing ever looked at the pages. This finds which files a chat is about and when a message means changing them.
 */

const OFFICE = 'docx|pptx|xlsx|pdf';
/** C:\a b\c d.docx or c:/a/c.docx. Names hold spaces, so a path ends at its first extension. */
const ABSOLUTE = new RegExp(String.raw`[A-Za-z]:[\\/](?:[^\\/:*?"<>|\r\n]+[\\/])*[^\\/:*?"<>|\r\n]*?\.(?:${OFFICE})\b`, 'gi');
const HOME_OR_ROOT = new RegExp(String.raw`(?:^|[\s"'(\x60])((?:~|/)[^\s"'<>|)\x60]*\.(?:${OFFICE}))\b`, 'gi');
const RELATIVE = new RegExp(String.raw`(?:^|[\s"'(\x60])((?:[\w.-]+[\\/])*[\w.-]+\.(?:${OFFICE}))\b`, 'gi');

/** Every office file a piece of text names, in order. Relative ones come after the rest, as they are only a guess. */
export function documentPaths(text: string): string[] {
    const absolute = [...text.matchAll(ABSOLUTE)].map((m) => m[0]);
    const rooted = [...text.matchAll(HOME_OR_ROOT)].map((m) => m[1]!);
    // What is left after the full paths: "report.docx", or "gitam/report.docx".
    const rest = text.replace(ABSOLUTE, ' ');
    const relative = [...rest.matchAll(RELATIVE)].map((m) => m[1]!).filter((p) => !rooted.includes(p));
    return [...new Set([...absolute, ...rooted, ...relative])];
}

async function isFile(file: string): Promise<boolean> {
    return (await stat(file).catch(() => undefined))?.isFile() ?? false;
}

/** The files among `named` that are there, tried from the project folder and from where the others live. */
async function existing(named: string[], cwd: string, near: string[] = []): Promise<string[]> {
    const found: string[] = [];
    const add = (file: string) => {
        const key = path.normalize(file).toLowerCase();
        if (!found.some((f) => path.normalize(f).toLowerCase() === key) && !/[\\/]\.freeagentcoder[\\/]/.test(file)) {
            found.push(path.normalize(file));
        }
    };
    for (const name of named) {
        if (path.isAbsolute(name)) {
            if (await isFile(name)) {
                add(name);
            }
            continue;
        }
        for (const dir of [cwd, ...near.map((f) => path.dirname(f))]) {
            if (await isFile(path.join(dir, name))) {
                add(path.join(dir, name));
                break;
            }
        }
    }
    return found;
}

/** The office files one message names, that really exist. */
export async function documentsNamed(text: string, cwd: string): Promise<string[]> {
    return existing(documentPaths(text), cwd);
}

interface ChatMessage {
    type: string;
    turnId?: string;
    prompt?: string;
    content?: string;
    quiet?: boolean;
    files?: { path: string }[];
}

const MAX_WORKING = 6;

/**
 * The files this chat is working on, the most recently mentioned first: named by the person, written by the agent, or
 * named in its replies (a script's output shows nowhere else). `lastTurnOnly` looks at the latest piece of work alone.
 */
export async function workingDocuments(transcript: readonly unknown[], cwd: string, options: { lastTurnOnly?: boolean } = {}): Promise<string[]> {
    const messages = transcript as ChatMessage[];
    const lastWork = options.lastTurnOnly ? [...messages].reverse().find((m) => m.type === 'turnStart' && !m.quiet)?.turnId : undefined;
    const mentioned: string[] = [];
    for (const message of messages) {
        if (options.lastTurnOnly && message.turnId !== lastWork) {
            continue;
        }
        const text = message.type === 'turnStart' ? message.prompt : message.type === 'assistant' ? message.content : undefined;
        if (text) {
            // Read back to front below: the file a message changes comes before the files it takes things from.
            const named = documentPaths(text);
            const isSource = (name: string) => SOURCE_BEFORE.test(text.slice(0, text.indexOf(name)));
            mentioned.push(...named.filter(isSource), ...named.filter((name) => !isSource(name)).reverse());
        }
        if (message.type === 'turnEnd') {
            mentioned.push(...(message.files ?? []).map((file) => file.path).filter((file) => new RegExp(`\\.(?:${OFFICE})$`, 'i').test(file)));
        }
    }
    const newestFirst = [...new Set(mentioned.reverse())];
    const absolute = await existing(newestFirst.filter((p) => path.isAbsolute(p)), cwd);
    const all = await existing(newestFirst, cwd, absolute);
    return all.slice(0, MAX_WORKING);
}

const CHANGES =
    /\b(?:replac\w*|reeplace|swap\w*|remov\w*|delet\w*|add|adding|insert\w*|append\w*|attach\w*|merg\w*|combin\w*|join|chang\w*|edit\w*|updat\w*|fix\w*|correct\w*|keep|put|mov\w*|reorder\w*|renam\w*|crop\w*|resiz\w*|extract\w*|split\w*|trim\w*|only\s+(?:the\s+)?(?:last|first|\d+))\b/i;
const CONVERTS = /\b(?:as|to|into|in)\s+(?:a\s+|an\s+)?(?:pdf|docx|word|pptx|xlsx)(?:\s+(?:format|file))?\b|\b(?:pdf|docx|pptx)\s+(?:format|version|copy)\b|\bconvert\w*\b|\bsave\s+as\b|\bexport\w*\b/i;
const POINTS_AT =
    /\b(?:it|this|that|the\s+(?:doc|docx|document|file|report|pdf|ppt|pptx|deck|presentation|workbook|spreadsheet|sheet)|(?:\d+(?:st|nd|rd|th)?\s+)?(?:slides?|pages?)|images?|pictures?|photos?|logos?|tables?|headings?|sections?|paragraphs?|cover)\b/i;
/** Making something new, perhaps from a file: "make a deck about report.pdf", "write a report on AI and add charts". */
const MAKES_NEW = /\b(?:make|create|build|generate|write|draft|design|prepare)\b[^.\n]{0,40}\b(?:deck|presentation|slides|ppt|pptx|report|document|docx|workbook|spreadsheet|brochure|poster|summary)\b[^.\n]{0,40}\b(?:on|about|from|for|based\s+on|using|of)\b/i;
const TAKES_OUT = /\b(?:replac\w*|reeplace|swap\w*|remov\w*|delet\w*)\b/i;

/** Whether a message means changing or converting a file that is there, rather than making something new. */
export function editsADocument(text: string, named: readonly string[], working: readonly string[]): boolean {
    if (!named.length && !working.length) {
        return false;
    }
    if (MAKES_NEW.test(text) && !TAKES_OUT.test(text)) {
        return false;
    }
    if (CONVERTS.test(text)) {
        return true;
    }
    return CHANGES.test(text) && (named.length > 0 || POINTS_AT.test(text));
}

const OPENS = /^\s*(?:(?:please|pls|can\s+you|could\s+you|just)\s+)*(?:open|show\s+me|view)\b/i;
const OPEN_WHAT = /^\s*(?:(?:please|pls|can\s+you|could\s+you|just)\s+)*(?:open|show\s+me|view)\s+(?:up\s+)?(?:it|this|that|(?:this|that|the|my)\s+(?:\w+\s+){0,2}?(?:doc|docx|document|file|report|pdf|ppt|pptx|deck|presentation|slides?|workbook|spreadsheet|excel|word\s+file))\b/i;

/** "open it", "open the doc", "open the docx with the last 4 slides", "open final report.pdf". */
export function opensADocument(text: string): boolean {
    return OPENS.test(text) && (OPEN_WHAT.test(text) || documentPaths(text).length > 0);
}

const KIND_WORDS: [RegExp, RegExp][] = [
    [/\bpdf\b/i, /\.pdf$/i],
    [/\b(?:doc|docx|word)\b/i, /\.docx$/i],
    [/\b(?:ppt|pptx|deck|presentation|slides?)\b/i, /\.pptx$/i],
    [/\b(?:xlsx|excel|workbook|spreadsheet)\b/i, /\.xlsx$/i],
];
const NOT_NAMES = new Set(['open', 'the', 'this', 'that', 'it', 'with', 'only', 'file', 'doc', 'docx', 'pdf', 'ppt', 'pptx', 'please', 'pls', 'show', 'me', 'view', 'and', 'my', 'a', 'on', 'of', 'in', 'to', 'up', 'just', 'can', 'could', 'you']);

/** Which of the chat's files a message means: the one whose name shares its words, of the kind it says, else the newest. */
export function pickDocument(text: string, documents: readonly string[]): string | undefined {
    const kind = KIND_WORDS.find(([word]) => word.test(text))?.[1];
    const pool = kind && documents.some((d) => kind.test(d)) ? documents.filter((d) => kind.test(d)) : documents;
    const words = (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => !NOT_NAMES.has(word));
    const score = (file: string) => {
        const name = path.basename(file).toLowerCase();
        return words.filter((word) => name.includes(word)).length;
    };
    return [...pool].sort((a, b) => score(b) - score(a))[0];
}

const MAX_KEPT_BYTES = 100 * 1024 * 1024;

/**
 * A copy of each file as it was when this chat first touched it. A script can overwrite a document, and undo knows only
 * what the file tools wrote: a real chat appended a template to the person's report again and again until Word called it
 * corrupt, with nothing left to go back to. Only the first copy in a chat is kept. Returns the copy for each file.
 */
export async function keepOriginals(root: string, chatId: string, files: readonly string[]): Promise<Map<string, string>> {
    const kept = new Map<string, string>();
    const folder = path.join(root, '.freeagentcoder', 'originals', chatId);
    for (const file of files) {
        const size = (await stat(file).catch(() => undefined))?.size;
        if (size === undefined || size > MAX_KEPT_BYTES) {
            continue;
        }
        const copy = path.join(folder, path.basename(file));
        if (!(await isFile(copy))) {
            await mkdir(folder, { recursive: true });
            await copyFile(file, copy).catch(() => undefined);
        }
        if (await isFile(copy)) {
            kept.set(file, copy);
        }
    }
    return kept;
}

/** "from this (template.docx)": the file a change takes things from, not the one it changes. */
const SOURCE_BEFORE = /\bfrom\s+(?:the\s+|this\s+|that\s+)?(?:file\s+)?\(?["']?$/i;

/** The file a message changes: the first it names that things are not taken from, else the chat's latest. */
export function fileBeingChanged(text: string, files: readonly string[]): string | undefined {
    const named = documentPaths(text);
    const main = named.find((name) => !SOURCE_BEFORE.test(text.slice(0, text.indexOf(name))));
    const base = main ? path.basename(main).toLowerCase() : undefined;
    return (base && files.find((file) => path.basename(file).toLowerCase() === base)) ?? files[0];
}

const PICTURE_PATH = /[A-Za-z]:[\\/](?:[^\\/:*?"<>|\r\n]+[\\/])*[^\\/:*?"<>|\r\n]*?\.(?:png|jpe?g)\b|(?:[\w.-]+[\\/])*[\w.-]+\.(?:png|jpe?g)\b/gi;

/** The pictures a message names, each once, by file name, in the order it says them. */
export function picturesNamed(text: string): string[] {
    return [...new Set([...text.matchAll(PICTURE_PATH)].map((m) => path.basename(m[0].replace(/\\/g, '/'))))];
}

/** "of those", "of the new ones": numbers counted within what is being added, because the person said so. */
const WITHIN_ADDED = /\b(?:of|from)\s+(?:those|these|them|the\s+(?:added|new|appended))\b/i;
const NUMBERED_PAGE = /\b(\d{1,3})(?:st|nd|rd|th)\b((?:\s*(?:,|and|&)\s*\d{1,3}(?:st|nd|rd|th)\b)*)\s+(?:slides?|pages?)\b|\b(?:slides?|pages?)\s+(\d{1,3})\b/gi;

/**
 * The pages a message means by number, counted in the file being changed. "add the last 4 slides from B, and on the 2nd
 * and 3rd slide put these" was rewritten by a model as "the 2nd and 3rd of those added", in every run and against a rule
 * telling it not to, and the pictures went on the wrong pages. So code reads the numbers. "last 4" names no page.
 */
export function pagesMeant(text: string): number[] {
    if (WITHIN_ADDED.test(text)) {
        return [];
    }
    const pages = new Set<number>();
    for (const match of text.matchAll(NUMBERED_PAGE)) {
        pages.add(Number(match[1] ?? match[3]));
        for (const more of (match[2] ?? '').matchAll(/\d+/g)) {
            pages.add(Number(more[0]));
        }
    }
    return [...pages].sort((a, b) => a - b);
}

/** The line shown to the person in place of a model's rewrite: what is known, in plain words. */
export function documentUnderstanding(text: string, files: readonly string[]): string {
    const main = fileBeingChanged(text, files);
    const pages = pagesMeant(text);
    return `Understood: changing ${main ? path.basename(main) : 'your document'}${pages.length ? `, where page${pages.length === 1 ? '' : 's'} ${pages.join(' and ')} ${pages.length === 1 ? 'is' : 'are'} counted from the start of that file` : ''}.`;
}

/** What the agent is told about the files: which they are, and where the originals went. */
export function workingFilesBlock(files: readonly string[], kept: ReadonlyMap<string, string>, text = '', earlier = ''): string {
    const main = fileBeingChanged(text, files);
    const pages = pagesMeant(text);
    // "keep the 2nd image on the 2nd slide": the pictures were named a message or two ago.
    const here = picturesNamed(text);
    const pictures = here.length ? here : picturesNamed(earlier);
    return [
        '<working-files source="FreeAgentCoder">',
        ...(main ? [`The file being changed is ${main}.`] : []),
        ...(main && pages.length ? [`In this message, page${pages.length === 1 ? '' : 's'} ${pages.join(' and ')} (the person may say "slide") ${pages.length === 1 ? 'is' : 'are'} page${pages.length === 1 ? '' : 's'} ${pages.join(' and ')} of ${path.basename(main)} exactly as it is now, counted from its start. They are not numbers within anything being added to it. Do this in one edit_document call with these numbers.`] : []),
        // A model given "remove it and keep 2nd.png on the 2nd slide" removed the pages, then swapped the pictures inside two chapters.
        ...(main && pages.length && pictures.length === pages.length ? [`Each of those pages becomes only its picture, in place of all that is on it: ${pages.map((page, i) => `page ${page} is ${pictures[i]}`).join(', ')}. That is replace_page_with_image for each one; it takes the old page away itself, so do not also use remove_pages or replace_image.`] : []),
        'This chat is about these files, the most recent first. "It", "the doc", "the report", and a slide or page number mean these unless the person names another file. In a Word document a "slide" is a page.',
        ...files.map((file) => `- ${file}${kept.has(file) ? ` (how it was when this chat began is kept at ${kept.get(file)})` : ''}`),
        'If the person says to undo or delete what was done, copy the kept file back over it. Do not make a new document unless they ask for one.',
        '</working-files>',
    ].join('\n');
}
