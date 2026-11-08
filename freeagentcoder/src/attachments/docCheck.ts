import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import { unzipSync } from 'fflate';
import { displayPath, toolError, type Tool } from '@agentic/core';
import { loadPdfJs } from './pdf';
import { renderToPdf } from './render';
import { childElements, findAll, findFirst, firstChild, parseXml, type XmlElement } from './xml';

/**
 * check_document: opens a finished deck, Word document or PDF and reports what
 * a reader would notice, so the agent fixes it before calling the work done:
 * empty template placeholders, text running off a slide or out of its box,
 * type too small to read, near-empty or overcrowded slides, runs of blank
 * paragraphs, leftover placeholder text, and blank PDF pages.
 */

const EMU_PER_PT = 12_700;
const PLACEHOLDER_TEXT = /lorem ipsum|click to (?:add|edit)|\[(?:insert|add|your)[^\]]*\]|\bTBD\b|\bTODO\b|xxx+|placeholder text|sample text/i;

export interface DocReport {
    kind: 'pptx' | 'docx' | 'pdf' | 'xlsx';
    summary: string;
    problems: string[];
}

const textOf = (el: XmlElement): string =>
    findAll(el, 't')
        .map((t) => t.children.filter((c): c is string => typeof c === 'string').join(''))
        .join('');

function partsOf(bytes: Uint8Array): Record<string, Uint8Array> {
    return unzipSync(bytes, { filter: (f) => /\.(xml|rels)$/i.test(f.name) });
}

const xml = (parts: Record<string, Uint8Array>, name: string) => (parts[name] ? parseXml(new TextDecoder().decode(parts[name])) : undefined);

export function checkPptx(bytes: Uint8Array): DocReport {
    const parts = partsOf(bytes);
    const size = xml(parts, 'ppt/presentation.xml');
    const sldSz = size && findFirst(size, 'sldSz');
    const width = Number(sldSz?.attrs.cx ?? 12_192_000);
    const height = Number(sldSz?.attrs.cy ?? 6_858_000);
    const slides = Object.keys(parts)
        .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
        .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)![1]) - Number(/(\d+)\.xml$/.exec(b)![1]));
    const problems: string[] = [];
    let pictures = 0;
    const smallSlides: number[] = [];
    slides.forEach((name, i) => {
        const root = xml(parts, name)!;
        const n = i + 1;
        const tree = findFirst(root, 'spTree');
        let words = 0;
        let visuals = 0;
        let chars = 0;
        let smallChars = 0;
        for (const shape of tree ? childElements(tree).filter((el) => ['sp', 'pic', 'graphicFrame', 'grpSp', 'cxnSp'].includes(el.name)) : []) {
            const ph = findFirst(shape, 'ph');
            const text = textOf(shape).trim();
            words += text ? text.split(/\s+/).length : 0;
            if (shape.name !== 'sp') {visuals++;}
            if (shape.name === 'sp' && ph && !text && !['sldNum', 'dt', 'ftr', 'hdr'].includes(ph.attrs.type ?? '')) {
                problems.push(`Slide ${n}: an empty ${ph.attrs.type ?? 'content'} placeholder shows "Click to add…" in PowerPoint. Fill it or delete it.`);
            }
            if (PLACEHOLDER_TEXT.test(text)) {
                problems.push(`Slide ${n}: placeholder text left in: "${text.slice(0, 60)}".`);
            }
            const xfrm = findFirst(shape, 'xfrm');
            const off = xfrm && firstChild(xfrm, 'off');
            const ext = xfrm && firstChild(xfrm, 'ext');
            if (off && ext) {
                const x = Number(off.attrs.x), y = Number(off.attrs.y), cx = Number(ext.attrs.cx), cy = Number(ext.attrs.cy);
                if (x < -EMU_PER_PT * 2 || y < -EMU_PER_PT * 2 || x + cx > width + EMU_PER_PT * 2 || y + cy > height + EMU_PER_PT * 2) {
                    const what = shape.name === 'pic' ? 'a picture' : shape.name === 'graphicFrame' ? 'a chart or table' : text ? `"${text.slice(0, 40)}"` : 'a shape';
                    problems.push(`Slide ${n}: ${what} runs off the slide (to ${((x + cx) / 914_400).toFixed(2)} × ${((y + cy) / 914_400).toFixed(2)} in on a ${(width / 914_400).toFixed(2)} × ${(height / 914_400).toFixed(2)} in slide).`);
                }
                if (shape.name === 'sp' && text) {
                    // Text that cannot fit its box: estimated lines at the font size against the box height.
                    const sizes = findAll(shape, 'rPr').map((r) => Number(r.attrs.sz)).filter((v) => v > 0);
                    const pt = sizes.length ? Math.min(...sizes) / 100 : 18;
                    const autofit = findFirst(shape, 'normAutofit') || findFirst(shape, 'spAutoFit');
                    if (cx > 0 && cy > 0 && !autofit) {
                        const charsPerLine = Math.max(1, cx / EMU_PER_PT / (pt * 0.52));
                        const paragraphs = childElements(findFirst(shape, 'txBody') ?? shape, 'p').map((para) => textOf(para));
                        const lines = paragraphs.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / charsPerLine)), 0);
                        if (lines * pt * 1.25 > (cy / EMU_PER_PT) * 1.2 + pt) {
                            problems.push(`Slide ${n}: "${text.slice(0, 40)}…" is too long for its box at ${pt} pt (about ${lines} lines in room for ${Math.max(1, Math.floor(cy / EMU_PER_PT / (pt * 1.25)))}). Shorten it, enlarge the box or split the slide.`);
                        }
                    }
                    // Footers, slide numbers and source lines along the bottom edge are meant to be small.
                    if (!ph?.attrs.type?.match(/sldNum|dt|ftr/) && y < height * 0.88) {
                        chars += text.length;
                        if (sizes.length && Math.max(...sizes) < 1200) {smallChars += text.length;}
                    }
                }
            }
        }
        if (chars > 80 && smallChars / chars > 0.5) {smallSlides.push(n);}
        if (tree) {pictures += findAll(tree, 'pic').length;}
        if (words < 4 && !visuals) {
            problems.push(`Slide ${n} is nearly empty: add its content or a visual, or remove it.`);
        } else if (words > 110) {
            problems.push(`Slide ${n} is crowded (${words} words): split it, or move detail to the speaker notes.`);
        }
    });
    if (smallSlides.length) {
        problems.push(`Most of the text on slide${smallSlides.length === 1 ? '' : 's'} ${smallSlides.join(', ')} is under 12 pt, too small to read on a screen: use 18 pt or more for body text (captions and sources can stay smaller).`);
    }
    return { kind: 'pptx', summary: `${slides.length} slides, ${pictures} pictures, ${(width / 914_400).toFixed(2)} × ${(height / 914_400).toFixed(2)} in`, problems: dedupe(problems) };
}

const TEXT_DECODER = new TextDecoder();

/** The name of every file in the package, pictures too: only the XML is unpacked for reading. */
function namesIn(bytes: Uint8Array): Set<string> {
    const names = new Set<string>();
    unzipSync(bytes, { filter: (file) => (names.add(file.name), false) });
    return names;
}

/**
 * What makes Word or PowerPoint call a file corrupted: a part pointing at a relationship that is not there, or at a file
 * the package does not hold. Moving XML from one document into another does this to every picture it carries, and python
 * reads the result happily, so a real report was called finished for four rounds while Word refused to open it.
 */
export function brokenLinks(parts: Record<string, Uint8Array>, held: ReadonlySet<string> = new Set(Object.keys(parts))): string[] {
    const problems: string[] = [];
    for (const name of Object.keys(parts)) {
        if (!/^(?:word\/(?:document|header\d*|footer\d*)|ppt\/slides\/slide\d+)\.xml$/i.test(name)) {continue;}
        const folder = name.slice(0, name.lastIndexOf('/'));
        const base = name.slice(name.lastIndexOf('/') + 1);
        const relsBytes = parts[`${folder}/_rels/${base}.rels`];
        const rels = new Map<string, { target: string; external: boolean }>();
        for (const tag of relsBytes ? TEXT_DECODER.decode(relsBytes).match(/<Relationship\b[^>]*>/g) ?? [] : []) {
            const id = /\bId="([^"]+)"/.exec(tag)?.[1];
            const target = /\bTarget="([^"]+)"/.exec(tag)?.[1];
            if (id && target) {rels.set(id, { target, external: /\bTargetMode="External"/.test(tag) });}
        }
        const used = new Set([...TEXT_DECODER.decode(parts[name]!).matchAll(/\br:(?:embed|id|link|pict)="([^"]+)"/g)].map((m) => m[1]!));
        const missing = [...used].filter((id) => !rels.has(id));
        if (missing.length) {
            problems.push(`${name} uses ${missing.length} link${missing.length === 1 ? '' : 's'} that the file does not define (${missing.slice(0, 4).join(', ')}): Word or PowerPoint will say the file is corrupted. Copied content must bring its pictures with it, each registered in this document.`);
        }
        const gone = [...used]
            .filter((id) => rels.has(id) && !rels.get(id)!.external)
            .map((id) => rels.get(id)!.target)
            .filter((target) => !held.has(target.startsWith('/') ? target.slice(1) : posixJoin(folder, target)));
        if (gone.length) {
            problems.push(`${name} points at ${gone.length} file${gone.length === 1 ? '' : 's'} missing from the package (${gone.slice(0, 3).join(', ')}): Word or PowerPoint will say the file is corrupted.`);
        }
    }
    return problems;
}

function posixJoin(folder: string, target: string): string {
    const parts = folder.split('/');
    for (const piece of target.split('/')) {
        if (piece === '..') {parts.pop();}
        else if (piece !== '.') {parts.push(piece);}
    }
    return parts.join('/');
}

const MAX_PAGES_LISTED = 150;

/** The text on each page of a PDF. */
export async function pageTexts(bytes: Uint8Array): Promise<string[]> {
    const pdfjs = await (await loadPdfJs()).getResolvedPDFJS();
    const task = pdfjs.getDocument({ data: bytes.slice(), verbosity: 0, disableFontFace: true });
    try {
        const doc = await task.promise;
        const texts: string[] = [];
        for (let n = 1; n <= doc.numPages; n++) {
            const page = await doc.getPage(n);
            texts.push((await page.getTextContent()).items.map((i: any) => i.str ?? '').join(' '));
            page.cleanup();
        }
        return texts;
    } finally {
        await task.destroy().catch(() => undefined);
    }
}

/**
 * Each page of a rendered document, in a line: how many pictures, and how it starts. This is what "the 2nd slide" and
 * "the last 4 pages" are read from. Guessing them from paragraph counts took the wrong content ("approximating the last
 * 4 pages") and swapped the wrong picture.
 */
export async function pageList(bytes: Uint8Array): Promise<string[]> {
    const pdfjs = await (await loadPdfJs()).getResolvedPDFJS();
    const task = pdfjs.getDocument({ data: bytes.slice(), verbosity: 0, disableFontFace: true });
    try {
        const doc = await task.promise;
        const pictureOps = new Set<number>([pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject, pdfjs.OPS.paintImageMaskXObject].filter((op) => op !== undefined));
        const lines: string[] = [];
        for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES_LISTED); n++) {
            const page = await doc.getPage(n);
            const text = (await page.getTextContent()).items.map((i: any) => i.str ?? '').join(' ').replace(/\s+/g, ' ').trim();
            const pictures = (await page.getOperatorList()).fnArray.filter((op: number) => pictureOps.has(op)).length;
            lines.push(`Page ${n}: ${pictures ? `${pictures} picture${pictures === 1 ? '' : 's'}, ` : ''}${text ? `"${text.slice(0, 80)}"` : 'no text'}`);
            page.cleanup();
        }
        if (doc.numPages > MAX_PAGES_LISTED) {lines.push(`and ${doc.numPages - MAX_PAGES_LISTED} more pages`);}
        return lines;
    } finally {
        await task.destroy().catch(() => undefined);
    }
}

/** A run of text on a rendered page, in points from the bottom left. */
interface Run {
    text: string;
    x: number;
    y: number;
    w: number;
    h: number;
}

const clip = (text: string) => (text.length > 40 ? `${text.slice(0, 40)}…` : text);

/** Where two runs of text cross: drawn over each other, not merely close (the lines of one paragraph sit a line apart). */
export function clashing(a: Run, b: Run): boolean {
    const across = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    if (across <= 4 || across < 0.3 * Math.min(a.w, b.w)) {return false;}
    const dy = Math.abs(a.y - b.y);
    // On one line, side by side is fine; on top of each other is not.
    if (dy < 0.5) {return across > 0.5 * Math.min(a.w, b.w) && a.text !== b.text;}
    return dy < 0.7 * Math.min(a.h, b.h);
}

/**
 * What a reader sees on the rendered pages that an outline or a script cannot show: text printed over other text, and
 * text that runs off the page. Claude checks its own decks this way after rendering them; ours went out with a figure
 * printed across its label and the lines of a list through each other.
 */
export async function textClashes(bytes: Uint8Array): Promise<string[]> {
    const pdfjs = await (await loadPdfJs()).getResolvedPDFJS();
    const task = pdfjs.getDocument({ data: bytes.slice(), verbosity: 0, disableFontFace: true });
    const found: string[] = [];
    try {
        const doc = await task.promise;
        for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES_LISTED); n++) {
            const page = await doc.getPage(n);
            const { width, height } = page.getViewport({ scale: 1 });
            const runs: Run[] = (await page.getTextContent()).items
                .filter((i: any) => typeof i.str === 'string' && i.str.trim() && Array.isArray(i.transform))
                .map((i: any) => ({ text: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width, h: i.height || Math.hypot(i.transform[2], i.transform[3]) }));
            const off = runs.find((r) => r.x < -2 || r.x + r.w > width + 2 || r.y < -2 || r.y + r.h > height + 2);
            if (off) {found.push(`Page ${n}: "${clip(off.text)}" runs off the page.`);}
            let shown = 0;
            for (let i = 0; i < runs.length && shown < 2; i++) {
                for (let j = i + 1; j < runs.length && shown < 2; j++) {
                    if (clashing(runs[i]!, runs[j]!)) {
                        found.push(`Page ${n}: "${clip(runs[i]!.text)}" is printed over "${clip(runs[j]!.text)}".`);
                        shown++;
                    }
                }
            }
            page.cleanup();
        }
    } finally {
        await task.destroy().catch(() => undefined);
    }
    return found;
}

/** check_document while changing someone's file: is it whole, and what is on each page. Their style is theirs. */
async function editingReport(file: string, ext: string, bytes: Uint8Array, shown: string, signal: AbortSignal): Promise<{ content: string; summary: string }> {
    const broken = ext === '.docx' || ext === '.pptx' ? brokenLinks(partsOf(bytes), namesIn(bytes)) : [];
    const rendered = await renderToPdf(file, signal);
    const pages = 'error' in rendered ? undefined : await pageList(new Uint8Array(await readFile(rendered.pdf))).catch(() => undefined);
    const lines = [
        broken.length ? `${shown} is BROKEN, and will not open cleanly:\n${broken.map((p) => `- ${p}`).join('\n')}` : `${shown}: every picture and link in it resolves.`,
        pages ? `What is on each page (${'via' in rendered ? rendered.via : ''}):\n${pages.join('\n')}` : `The pages could not be listed${'error' in rendered ? `: ${rendered.error}` : ''}.`,
    ];
    return { content: lines.join('\n\n'), summary: broken.length ? 'broken: will not open cleanly' : pages ? `${pages.length} pages listed` : 'whole' };
}

export function checkDocx(bytes: Uint8Array): DocReport {
    const parts = partsOf(bytes);
    const doc = xml(parts, 'word/document.xml');
    const body = doc && findFirst(doc, 'body');
    const problems: string[] = [];
    let blankRun = 0;
    let blankRuns = 0;
    let longestBlank = 0;
    let words = 0;
    let headings = 0;
    const paragraphs = body ? childElements(body, 'p') : [];
    for (const p of paragraphs) {
        const text = textOf(p).trim();
        const hasContent = text || findFirst(p, 'drawing') || findFirst(p, 'pict') || findFirst(p, 'br');
        const style = findFirst(p, 'pStyle')?.attrs.val ?? '';
        if (/heading|title/i.test(style)) {headings++;}
        if (!hasContent) {
            blankRun++;
            continue;
        }
        if (blankRun >= 2) {
            blankRuns++;
            longestBlank = Math.max(longestBlank, blankRun);
        }
        blankRun = 0;
        words += text.split(/\s+/).filter(Boolean).length;
        if (PLACEHOLDER_TEXT.test(text)) {problems.push(`Placeholder text left in: "${text.slice(0, 60)}".`);}
    }
    problems.push(...brokenLinks(parts, namesIn(bytes)));
    if (blankRuns) {problems.push(`${blankRuns} gap${blankRuns === 1 ? '' : 's'} made of empty paragraphs (up to ${longestBlank} in a row): set paragraph spacing or a page break instead.`);}
    if (words > 600 && headings === 0) {problems.push('A long document with no headings: add Heading 1 and 2 styles so it can be scanned (and gets a table of contents).');}
    for (const tbl of body ? findAll(body, 'tbl') : []) {
        const cells = findAll(tbl, 'tc');
        const empty = cells.filter((c) => !textOf(c).trim()).length;
        if (cells.length >= 4 && empty / cells.length > 0.4) {problems.push(`A table has ${empty} of ${cells.length} cells empty: fill them or remove the empty rows and columns.`);}
    }
    const images = body ? findAll(body, 'drawing').length : 0;
    return { kind: 'docx', summary: `${words} words, ${headings} headings, ${images} images, ${body ? findAll(body, 'tbl').length : 0} tables`, problems: dedupe(problems) };
}

export async function checkPdf(bytes: Uint8Array): Promise<DocReport> {
    const pdfjs = await (await loadPdfJs()).getResolvedPDFJS();
    const task = pdfjs.getDocument({ data: bytes.slice(), verbosity: 0, disableFontFace: true });
    const doc = await task.promise;
    const problems: string[] = [];
    const blank: number[] = [];
    let sparse = 0;
    for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const text = (await page.getTextContent()).items.map((i: any) => i.str ?? '').join(' ').trim();
        const ops = (await page.getOperatorList()).fnArray.length;
        if (text.length < 15 && ops < 25) {blank.push(n);}
        else if (text.length < 60 && ops < 60) {sparse++;}
        if (PLACEHOLDER_TEXT.test(text)) {problems.push(`Page ${n}: placeholder text left in.`);}
        page.cleanup();
    }
    if (blank.length) {problems.push(`Blank page${blank.length === 1 ? '' : 's'}: ${blank.join(', ')}. Remove them or the page breaks that make them.`);}
    const pages = doc.numPages;
    await task.destroy().catch(() => undefined);
    return { kind: 'pdf', summary: `${pages} pages${sparse ? `, ${sparse} with very little on them` : ''}`, problems: dedupe(problems) };
}

function dedupe(items: string[]): string[] {
    return [...new Set(items)].slice(0, 25);
}

interface Cell {
    row: number;
    col: number;
    /** What the cell shows (a number, a string, an error); empty for a formula openpyxl never calculated. */
    value: string;
    kind: 'number' | 'text' | 'error' | 'other';
    formula?: string;
}

/** "AB" → 28. */
function columnIndex(letters: string): number {
    return [...letters.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
}

function columnName(index: number): string {
    let name = '';
    for (let n = index; n > 0; n = Math.floor((n - 1) / 26)) {
        name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
    }
    return name;
}

/** Figures written as text ("1,200.50", "$90", "12%"): sums, charts and sorting skip them. A bare digit string may be an ID. */
const NUMBER_AS_TEXT = /^\s*[-+]?[$€£₹]?\s?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s?%?\s*$/;
const LOOKS_FORMATTED = /[,.%$€£₹]/;
const TOTAL_LABEL = /^\s*(?:grand\s+)?(?:sub)?totals?\b|^\s*(?:sum|average)\b/i;
/** A cell or range in a formula, with its sheet when it names one: Sales!B2:B40, 'Q1 data'!C3, D7. */
const REFERENCE = /(?<![\w.$])(?:(?:'((?:[^']|'')+)'|([A-Za-z_][\w.]*))!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?(?![\w(])/g;

/**
 * A workbook as someone opening it would meet it: errors in cells, formulas that point at a missing sheet or at empty
 * cells, figures stored as text, a total typed in instead of summed, data with no header, a long sheet whose header
 * scrolls away, text cut off by a column left at its default width, empty sheets and leftover placeholder text.
 */
export function checkXlsx(bytes: Uint8Array): DocReport {
    const parts = partsOf(bytes);
    const book = xml(parts, 'xl/workbook.xml');
    const rels = xml(parts, 'xl/_rels/workbook.xml.rels');
    const shared = xml(parts, 'xl/sharedStrings.xml');
    const strings = shared ? childElements(shared, 'si').map(textOf) : [];
    const targets = new Map((rels ? findAll(rels, 'Relationship') : []).map((r) => [r.attrs.Id ?? '', r.attrs.Target ?? '']));
    const sheets = (book ? findAll(book, 'sheet') : []).map((s) => {
        const target = targets.get(s.attrs.id ?? '') ?? '';
        const file = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
        return { name: s.attrs.name ?? 'Sheet', doc: xml(parts, file) };
    });
    const known = new Set(sheets.map((s) => s.name.toLowerCase()));
    const problems: string[] = [];
    const cellsBySheet = new Map<string, Cell[]>();
    let filled = 0;
    let formulas = 0;

    for (const sheet of sheets) {
        const cells: Cell[] = [];
        for (const c of sheet.doc ? findAll(sheet.doc, 'c') : []) {
            const ref = /^([A-Z]+)(\d+)$/.exec(c.attrs.r ?? '');
            if (!ref) {continue;}
            const f = firstChild(c, 'f');
            const v = firstChild(c, 'v');
            const raw = v ? v.children.filter((x): x is string => typeof x === 'string').join('') : '';
            const type = c.attrs.t;
            const value = type === 's' ? (strings[Number(raw)] ?? '') : type === 'inlineStr' ? textOf(c) : raw;
            const formula = f ? f.children.filter((x): x is string => typeof x === 'string').join('') : undefined;
            if (!value && formula === undefined) {continue;}
            const kind = type === 'e' ? 'error' : type === 's' || type === 'inlineStr' || type === 'str' ? 'text' : type === 'b' ? 'other' : 'number';
            cells.push({ row: Number(ref[2]), col: columnIndex(ref[1]!), value, kind, formula });
        }
        cellsBySheet.set(sheet.name.toLowerCase(), cells);
        filled += cells.length;
        formulas += cells.filter((c) => c.formula !== undefined).length;
    }

    for (const sheet of sheets) {
        const cells = cellsBySheet.get(sheet.name.toLowerCase()) ?? [];
        const at = (c: Cell) => `${sheet.name}!${columnName(c.col)}${c.row}`;
        if (!cells.length) {
            problems.push(`Sheet "${sheet.name}" is empty: fill it or remove it.`);
            continue;
        }
        for (const c of cells.filter((x) => x.kind === 'error').slice(0, 5)) {problems.push(`${at(c)} shows ${c.value}: fix the formula or the data it uses.`);}
        for (const c of cells) {
            if (c.formula === undefined) {continue;}
            if (/#REF!/i.test(c.formula)) {
                problems.push(`${at(c)}: the formula points at a cell that no longer exists (#REF!).`);
                continue;
            }
            for (const m of c.formula.replace(/"[^"]*"/g, '""').matchAll(REFERENCE)) {
                const target = (m[1]?.replace(/''/g, "'") ?? m[2] ?? sheet.name).toLowerCase();
                if (!known.has(target)) {
                    problems.push(`${at(c)}: the formula uses sheet "${m[1] ?? m[2]}", which this workbook does not have.`);
                    break;
                }
                const [c1, r1] = [columnIndex(m[3]!), Number(m[4])];
                const [c2, r2] = m[5] ? [columnIndex(m[5]), Number(m[6])] : [c1, r1];
                const inside = (x: Cell) => x.row >= Math.min(r1, r2) && x.row <= Math.max(r1, r2) && x.col >= Math.min(c1, c2) && x.col <= Math.max(c1, c2);
                if (!(cellsBySheet.get(target) ?? []).some(inside)) {
                    problems.push(`${at(c)}: the formula's ${m[0].replace(/^.*!/, '')} is empty, so it shows nothing or 0: point it at the data.`);
                    break;
                }
            }
        }
        const asText = cells.filter((x) => x.row > 1 && x.kind === 'text' && x.formula === undefined && NUMBER_AS_TEXT.test(x.value) && LOOKS_FORMATTED.test(x.value));
        if (asText.length >= 3) {
            const examples = asText.slice(0, 2).map((x) => `${columnName(x.col)}${x.row} "${x.value}"`).join(', ');
            problems.push(`Sheet "${sheet.name}": ${asText.length} figures are stored as text (${examples}), so sums, charts and sorting skip them: write numbers and give them a number format.`);
        }
        for (const label of cells.filter((x) => x.kind === 'text' && TOTAL_LABEL.test(x.value))) {
            const typed = cells.filter((x) => x.row === label.row && x.col > label.col && x.kind === 'number' && x.formula === undefined);
            if (typed.length) {problems.push(`${at(label)} "${label.value.trim()}": its figures are typed in, so they stop matching when the data changes: use formulas (=SUM(…)).`);}
        }
        const rows = new Set(cells.map((x) => x.row));
        const header = cells.filter((x) => x.row === 1);
        if (rows.size >= 2 && header.length && !header.some((x) => x.kind === 'text')) {problems.push(`Sheet "${sheet.name}" has no header row: name each column in row 1.`);}
        const frozen = sheet.doc ? findAll(sheet.doc, 'pane').some((p) => p.attrs.state === 'frozen') : false;
        if (rows.size >= 25 && header.some((x) => x.kind === 'text') && !frozen) {problems.push(`Sheet "${sheet.name}" has ${rows.size} rows and its header scrolls away: freeze it (freeze_panes = "A2").`);}
        const widths = (sheet.doc ? findAll(sheet.doc, 'col') : []).filter((col) => col.attrs.width);
        const sized = (col: number) => widths.some((w) => col >= Number(w.attrs.min) && col <= Number(w.attrs.max));
        const cut = new Map<number, number>();
        for (const x of cells) {
            if (x.kind === 'text' && x.value.length > 18 && !sized(x.col)) {cut.set(x.col, (cut.get(x.col) ?? 0) + 1);}
        }
        const narrow = [...cut].filter(([, count]) => count >= 3).map(([col]) => columnName(col));
        if (narrow.length) {problems.push(`Sheet "${sheet.name}": column${narrow.length === 1 ? '' : 's'} ${narrow.join(', ')} ${narrow.length === 1 ? 'is' : 'are'} at the default width, so long text is cut off: set column widths to fit.`);}
        const placeholder = cells.find((x) => x.kind === 'text' && PLACEHOLDER_TEXT.test(x.value));
        if (placeholder) {problems.push(`${at(placeholder)}: placeholder text left in.`);}
    }

    const names = Object.keys(parts);
    const charts = names.filter((n) => /^xl\/charts\/chart\d*\.xml$/i.test(n)).length;
    const tables = names.filter((n) => /^xl\/tables\/table\d*\.xml$/i.test(n)).length;
    const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
    return {
        kind: 'xlsx',
        summary: `${count(sheets.length, 'sheet')} (${sheets.map((s) => s.name).join(', ')}), ${count(filled, 'filled cell')}, ${count(formulas, 'formula')}, ${count(charts, 'chart')}, ${count(tables, 'table')}`,
        problems: dedupe(problems),
    };
}

/**
 * Looks at the rendered pages (a vision model reading the PDF) and returns
 * what a reader would notice, or undefined when no model can look.
 */
export type VisualReview = (pdf: Uint8Array, name: string, signal: AbortSignal) => Promise<string | undefined>;

/** Inline PDFs above this are not sent for review. */
const MAX_REVIEW_BYTES = 18_000_000;

/** The pages as they look: rendered, then read by a vision model. A line saying why when that is not possible. */
async function lookAt(file: string, look: VisualReview | undefined, signal: AbortSignal): Promise<string> {
    if (!look) {
        return 'Not looked at visually: no reviewer is available, so only the file structure was checked.';
    }
    const rendered = await renderToPdf(file, signal);
    if ('error' in rendered) {
        return `Not looked at visually: ${rendered.error}`;
    }
    const pdf = new Uint8Array(await readFile(rendered.pdf));
    if (pdf.byteLength > MAX_REVIEW_BYTES) {
        return `Not looked at visually: the rendered PDF is ${Math.round(pdf.byteLength / 1e6)} MB; compress its pictures and check again.`;
    }
    try {
        const review = await look(pdf, path.basename(file), signal);
        return review?.trim()
            ? `How it looks (rendered with ${rendered.via}, reviewed page by page):\n${review.trim()}`
            : 'Not looked at visually: no Gemini key is set, so only the file structure was checked.';
    } catch (err) {
        return `Not looked at visually: ${err instanceof Error ? err.message.slice(0, 200) : String(err)}`;
    }
}

/** The clashes on a document's rendered pages; none when it cannot be rendered. */
async function renderedClashes(file: string, signal: AbortSignal): Promise<string[]> {
    const rendered = await renderToPdf(file, signal);
    if ('error' in rendered) {return [];}
    return textClashes(new Uint8Array(await readFile(rendered.pdf))).catch(() => []);
}

/** check_document without a visual review: the file structure only. */
export const checkDocumentTool: Tool<{ path: string }> = documentCheckTool();

/** check_document; with `look`, the rendered pages are also reviewed by a vision model. */
export function documentCheckTool(look?: VisualReview, editing: () => boolean = () => false): Tool<{ path: string }> {
    return {
        name: 'check_document',
        description:
            'Open a finished .pptx, .docx, .pdf or .xlsx and report what a reader would notice: empty template placeholders, text off the slide or too long for its box, type too small, near-empty or crowded slides, blank paragraphs used as spacing, leftover placeholder text, blank pages; in a workbook, cell errors, formulas pointing at a missing sheet or at empty cells, figures stored as text and typed-in totals. For documents it also renders the pages and has a vision model look at them (cut-off or overlapping text, contrast, walls of text, weak pictures, inconsistent design, a weak structure). Run it on every document you make before calling it done, fix what it finds in the build script, rebuild and check again.',
        parameters: {
            type: 'object',
            properties: { path: { type: 'string', description: 'The .pptx, .docx, .pdf or .xlsx to check' } },
            required: ['path'],
        },
        kind: 'read',
        label: (a, ws) => `Check ${displayPath(ws, ws.resolve(a.path))}`,
        paths: (a, ws) => [ws.resolve(a.path)],
        async prepare(args, ctx) {
            const file = ctx.workspace.resolve(args.path);
            const ext = path.extname(file).toLowerCase();
            if (!['.pptx', '.docx', '.pdf', '.xlsx'].includes(ext)) {return toolError('check_document reads .pptx, .docx, .pdf and .xlsx files.');}
            return {
                run: async () => {
                    try {
                        const bytes = new Uint8Array(await readFile(file));
                        if (editing() && ext !== '.xlsx') {
                            return await editingReport(file, ext, bytes, displayPath(ctx.workspace, file), ctx.signal);
                        }
                        const report = ext === '.pptx' ? checkPptx(bytes) : ext === '.docx' ? checkDocx(bytes) : ext === '.xlsx' ? checkXlsx(bytes) : await checkPdf(bytes);
                        if (ext !== '.xlsx') {
                            report.problems.push(...(await renderedClashes(file, ctx.signal)).map((c) => `${c} Shorten it, give it more room or move it, then rebuild.`));
                        }
                        const shown = displayPath(ctx.workspace, file);
                        const structure = report.problems.length
                            ? `${shown}: ${report.summary}.\nNot done yet: fix these, rebuild, and check again:\n${report.problems.map((p) => `- ${p}`).join('\n')}`
                            : `${shown}: ${report.summary}. No layout problems found in the file.`;
                        // A workbook is read cell by cell; as rendered pages it would only be a grid cut across sheets of paper.
                        const seen = ext === '.xlsx' ? 'Checked cell by cell (a workbook is not reviewed as pages).' : await lookAt(file, look, ctx.signal);
                        const reviewed = seen.startsWith('How it looks');
                        const ready = reviewed && /\bready as it is\b/i.test(seen);
                        return {
                            content: `${structure}\n\n${seen}${reviewed && !ready ? '\nFix what the review lists in the build script, rebuild, and check again.' : ''}`,
                            summary: report.problems.length
                                ? `${report.problems.length} problem${report.problems.length === 1 ? '' : 's'}`
                                : reviewed && !ready
                                  ? 'reviewed: changes suggested'
                                  : 'looks right',
                        };
                    } catch (err) {
                        return toolError(`Could not open ${args.path}: ${err instanceof Error ? err.message : String(err)}`);
                    }
                },
            };
        },
    };
}
