import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

/**
 * Changing a Word or PowerPoint file by page, done by this code and not by a script a model writes. On the same real
 * task a strong model managed it in Python and free ones did not: told in plain words to work on a copy and run a script
 * once, they re-ran theirs on its own output until an 8-page report had 21 pages, for 855K tokens. The same lesson as
 * make_deck: what must come out right is not left to a model. It says what to do, by page, and this does it.
 *
 * Everything works on the file's own XML, so what is not asked about stays exactly as it was.
 */

export type Parts = Record<string, Uint8Array>;

export type EditStep =
    | { action: 'replace_page_with_image'; page: number; image: Uint8Array; imageName: string }
    | { action: 'remove_pages'; pages: number[] }
    | { action: 'append_pages'; from: Parts; fromPages: string[]; pages: string }
    | { action: 'replace_image'; nth: number; image: Uint8Array; imageName: string }
    | { action: 'replace_text'; find: string; replace: string };

export class EditError extends Error {}

const decode = (bytes: Uint8Array | undefined) => (bytes ? strFromU8(bytes) : '');
export const openPackage = (bytes: Uint8Array): Parts => unzipSync(bytes);
export const savePackage = (parts: Parts): Uint8Array => zipSync(parts, { level: 6 });

/** The children of the element that starts at `from` and ends at `end`, as spans of the text. */
function childSpans(xml: string, from: number, end: number): [number, number][] {
    const spans: [number, number][] = [];
    let depth = 0;
    let start = 0;
    let i = from;
    while (i < end) {
        const open = xml.indexOf('<', i);
        if (open < 0 || open >= end) {
            break;
        }
        if (xml.startsWith('<!--', open)) {
            i = xml.indexOf('-->', open) + 3;
            continue;
        }
        let close = open + 1;
        let quote = '';
        for (; close < end; close++) {
            const c = xml[close];
            if (quote) {
                if (c === quote) {
                    quote = '';
                }
            } else if (c === '"' || c === "'") {
                quote = c;
            } else if (c === '>') {
                break;
            }
        }
        const closing = xml[open + 1] === '/';
        const selfClosing = xml[close - 1] === '/';
        if (closing) {
            depth--;
            if (depth === 0) {
                spans.push([start, close + 1]);
            }
        } else {
            if (depth === 0) {
                start = open;
            }
            if (selfClosing) {
                if (depth === 0) {
                    spans.push([start, close + 1]);
                }
            } else {
                depth++;
            }
        }
        i = close + 1;
    }
    return spans;
}

interface Body {
    head: string;
    children: string[];
    tail: string;
}

function readBody(xml: string): Body {
    const open = /<w:body\b[^>]*>/.exec(xml);
    const end = xml.lastIndexOf('</w:body>');
    if (!open || end < 0) {
        throw new EditError('This Word file has no document body.');
    }
    const from = open.index + open[0].length;
    return { head: xml.slice(0, from), children: childSpans(xml, from, end).map(([a, b]) => xml.slice(a, b)), tail: xml.slice(end) };
}

const unescapeXml = (text: string) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** The words of a piece of the body. A text box is written twice, once for old readers: only one is read. */
const textOf = (xml: string) => [...xml.replace(/<mc:Fallback\b.*?<\/mc:Fallback>/gs, '').matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => unescapeXml(m[1]!)).join('');
const flat = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const isSection = (xml: string) => xml.startsWith('<w:sectPr');
const sectionIn = (xml: string) => /<w:sectPr\b.*?<\/w:sectPr>/s.exec(xml)?.[0];
const PAGE_BREAK = /<w:br\b[^>]*w:type="page"[^>]*\/?>/;

/** Whether a body child ends its page: a page break after its text, or a section that starts a new page. */
function endsPage(xml: string): boolean {
    const at = xml.search(PAGE_BREAK);
    if (at >= 0 && !/<w:t[\s>]/.test(xml.slice(at))) {
        return true;
    }
    const section = /<w:pPr>(?:(?!<\/w:pPr>).)*<w:sectPr\b(?:(?!<\/w:sectPr>).)*<\/w:sectPr>/s.exec(xml)?.[0];
    return !!section && !/<w:type\s+w:val="continuous"/.test(section);
}

/** Whether a body child starts on a new page: page-break-before, or a page break ahead of its text. */
function startsPage(xml: string): boolean {
    if (/<w:pageBreakBefore(?:\s*\/>|\s+w:val="(?:1|true|on)")/.test(xml.slice(0, xml.indexOf('</w:pPr>') + 1 || 0))) {
        return true;
    }
    const at = xml.search(PAGE_BREAK);
    return at >= 0 && /<w:t[\s>]/.test(xml.slice(at));
}

/**
 * Which page each body child starts on (from 0). The breaks written in the file say most of it, and the rendered text of
 * each page (`pages`, when there is one) corrects it where text simply flowed onto the next page.
 */
export function pagesOfChildren(children: string[], pages: string[]): number[] {
    const rendered = pages.map(flat);
    const last = Math.max(rendered.length - 1, 0);
    const out: number[] = [];
    let page = 0;
    let cursor = 0;
    children.forEach((child, index) => {
        // A page break, then an empty paragraph that only ends the section: one new page, not two. A real cover ended so,
        // which put every later page one out, and "page 2" a page that did not exist.
        if (index > 0 && !textOf(child).trim() && sectionIn(child) && endsPage(children[index - 1]!)) {
            out.push(Math.max(page - 1, 0));
            return;
        }
        if (index > 0 && startsPage(child) && !endsPage(children[index - 1]!)) {
            page++;
            cursor = 0;
        }
        const whole = flat(textOf(child));
        const start = whole.slice(0, 40);
        if (start.length >= 6 && rendered.length) {
            let found = (rendered[page] ?? '').indexOf(start, cursor);
            if (found < 0) {
                for (let ahead = page + 1; ahead <= Math.min(page + 4, last); ahead++) {
                    const there = rendered[ahead]!.indexOf(start);
                    if (there >= 0) {
                        page = ahead;
                        found = there;
                        break;
                    }
                }
            }
            if (found >= 0) {
                cursor = found + Math.min(whole.length, (rendered[page] ?? '').length - found);
            }
        }
        out.push(rendered.length ? Math.min(page, last) : page);
        if (endsPage(child)) {
            page++;
            cursor = 0;
        }
    });
    return out;
}

/** "last 4", "5-8", "2,3" or "2": page numbers from 1, in order, each one checked. */
export function parsePages(pages: string, total: number): number[] {
    const said = pages.trim().toLowerCase();
    const lastN = /^last\s+(\d+)(?:\s+(?:pages?|slides?))?$/.exec(said);
    if (lastN) {
        const n = Number(lastN[1]);
        if (n < 1 || n > total) {
            throw new EditError(`That file has ${total} pages, so there is no "last ${n}".`);
        }
        return Array.from({ length: n }, (_, i) => total - n + 1 + i);
    }
    const out: number[] = [];
    for (const part of said.split(',')) {
        const range = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part);
        if (!range) {
            throw new EditError(`Say pages as "last 4", "5-8" or "2,3", not "${pages}".`);
        }
        const from = Number(range[1]);
        const to = range[2] ? Number(range[2]) : from;
        for (let page = from; page <= to; page++) {
            if (page < 1 || page > total) {
                throw new EditError(`That file has ${total} pages, so there is no page ${page}.`);
            }
            out.push(page);
        }
    }
    return [...new Set(out)];
}

/** A picture's kind and size in pixels, from its first bytes. */
export function imageInfo(bytes: Uint8Array, name: string): { ext: string; contentType: string; width: number; height: number } {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length > 24 && bytes[0] === 0x89 && bytes[1] === 0x50) {
        return { ext: 'png', contentType: 'image/png', width: view.getUint32(16), height: view.getUint32(20) };
    }
    if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
        for (let i = 2; i + 9 < bytes.length; ) {
            if (bytes[i] !== 0xff) {
                i++;
                continue;
            }
            const marker = bytes[i + 1]!;
            if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
                return { ext: 'jpeg', contentType: 'image/jpeg', width: view.getUint16(i + 7), height: view.getUint16(i + 5) };
            }
            i += 2 + view.getUint16(i + 2);
        }
    }
    throw new EditError(`${name} is not a PNG or JPEG picture.`);
}

const EMU_PER_TWIP = 635;
/** A little room is left under a whole-page picture, so the page break after it cannot spill onto a page of its own. */
const PAGE_SLACK_EMU = 0.35 * 914_400;

/** The room inside the margins, in EMU, from the last section of a document. */
function usableArea(section: string): { width: number; height: number } {
    const size = /<w:pgSz\b[^>]*>/.exec(section)?.[0] ?? '';
    const margin = /<w:pgMar\b[^>]*>/.exec(section)?.[0] ?? '';
    const read = (tag: string, name: string, fallback: number) => Number(new RegExp(`w:${name}="(\\d+)"`).exec(tag)?.[1] ?? fallback);
    return {
        width: (read(size, 'w', 11906) - read(margin, 'left', 1440) - read(margin, 'right', 1440)) * EMU_PER_TWIP,
        height: (read(size, 'h', 16838) - read(margin, 'top', 1440) - read(margin, 'bottom', 1440)) * EMU_PER_TWIP - PAGE_SLACK_EMU,
    };
}

function fit(image: { width: number; height: number }, area: { width: number; height: number }): { cx: number; cy: number } {
    const scale = Math.min(area.width / image.width, area.height / image.height);
    return { cx: Math.round(image.width * scale), cy: Math.round(image.height * scale) };
}

const RELS = 'word/_rels/document.xml.rels';
const DOCUMENT = 'word/document.xml';

/** The relationships of a part, as a small editable list. */
class Relationships {
    private next: number;

    constructor(private xml: string) {
        this.next = Math.max(0, ...[...xml.matchAll(/\bId="rId(\d+)"/g)].map((m) => Number(m[1]))) + 1;
    }

    add(type: string, target: string, external = false): string {
        const id = `rId${this.next++}`;
        const tag = `<Relationship Id="${id}" Type="${type}" Target="${escapeXml(target)}"${external ? ' TargetMode="External"' : ''}/>`;
        this.xml = this.xml.includes('</Relationships>') ? this.xml.replace('</Relationships>', `${tag}</Relationships>`) : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tag}</Relationships>`;
        return id;
    }

    find(id: string): { type: string; target: string; external: boolean } | undefined {
        const tag = [...this.xml.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((t) => new RegExp(`\\bId="${id}"`).test(t));
        if (!tag) {
            return undefined;
        }
        return { type: /\bType="([^"]+)"/.exec(tag)?.[1] ?? '', target: unescapeXml(/\bTarget="([^"]+)"/.exec(tag)?.[1] ?? ''), external: /TargetMode="External"/.test(tag) };
    }

    toString(): string {
        return this.xml;
    }
}

const IMAGE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';

function ensureContentType(parts: Parts, ext: string, contentType: string): void {
    const types = decode(parts['[Content_Types].xml']);
    if (!new RegExp(`Extension="${ext}"`, 'i').test(types)) {
        parts['[Content_Types].xml'] = strToU8(types.replace(/<Types\b[^>]*>/, (open) => `${open}<Default Extension="${ext}" ContentType="${contentType}"/>`));
    }
}

/** Puts a picture in the package; a new name every time, as one file can be used in several places. */
function addMedia(parts: Parts, folder: string, bytes: Uint8Array, ext: string): string {
    let n = 1;
    while (parts[`${folder}/media/fyx-edit-${n}.${ext}`]) {
        n++;
    }
    parts[`${folder}/media/fyx-edit-${n}.${ext}`] = bytes;
    return `media/fyx-edit-${n}.${ext}`;
}

const DRAWING_NS =
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

function pictureParagraph(rid: string, id: number, size: { cx: number; cy: number }, name: string, pageBreakBefore: boolean): string {
    const safe = escapeXml(name).replace(/"/g, '&quot;');
    return `<w:p><w:pPr>${pageBreakBefore ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline ${DRAWING_NS} distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${size.cx}" cy="${size.cy}"/><wp:docPr id="${id}" name="${safe}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${safe}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${size.cx}" cy="${size.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

const BREAK_PARAGRAPH = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

/** Brings what copied content needs from the other document: its namespaces and the styles this one lacks. */
function bringAlong(target: Parts, head: string, source: Parts, copied: string): string {
    const sourceHead = /<w:document\b[^>]*>/.exec(decode(source[DOCUMENT]))?.[0] ?? '';
    const missing = [...sourceHead.matchAll(/\bxmlns:(\w+)="([^"]+)"/g)].filter((m) => !head.includes(`xmlns:${m[1]}=`));
    const widened = head.replace(/<w:document\b/, (open) => `${open}${missing.map((m) => ` xmlns:${m[1]}="${m[2]}"`).join('')}`);

    const sourceStyles = decode(source['word/styles.xml']);
    let styles = decode(target['word/styles.xml']);
    if (sourceStyles && styles) {
        const definition = (id: string) => new RegExp(`<w:style\\b[^>]*w:styleId="${id}"[^>]*>.*?</w:style>`, 's').exec(sourceStyles)?.[0];
        const wanted = [...new Set([...copied.matchAll(/<w:(?:pStyle|rStyle|tblStyle)\s+w:val="([^"]+)"/g)].map((m) => m[1]!))];
        for (let i = 0; i < wanted.length; i++) {
            const id = wanted[i]!;
            if (new RegExp(`w:styleId="${id}"`).test(styles)) {
                continue;
            }
            const style = definition(id);
            if (style) {
                styles = styles.replace('</w:styles>', `${style}</w:styles>`);
                for (const parent of style.matchAll(/<w:(?:basedOn|next|link)\s+w:val="([^"]+)"/g)) {
                    wanted.push(parent[1]!);
                }
            }
        }
        target['word/styles.xml'] = strToU8(styles);
    }
    return widened;
}

const wordMediaFolder = 'word';

/** Copies pictures and links a piece of another document uses into this one, and points it at the new ones. */
function bringLinks(xml: string, source: Parts, target: Parts, rels: Relationships): string {
    const sourceRels = new Relationships(decode(source[RELS]));
    const moved = new Map<string, string>();
    return xml.replace(/\br:(embed|id|link|pict)="([^"]+)"/g, (whole, kind: string, id: string) => {
        if (moved.has(id)) {
            return `r:${kind}="${moved.get(id)}"`;
        }
        const rel = sourceRels.find(id);
        if (!rel) {
            return whole;
        }
        let target_ = rel.target;
        if (!rel.external) {
            const path = target_.startsWith('/') ? target_.slice(1) : `word/${target_}`;
            const bytes = source[path];
            if (!bytes) {
                return whole;
            }
            const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
            ensureContentType(target, ext, ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'gif' ? 'image/gif' : 'application/octet-stream');
            target_ = addMedia(target, wordMediaFolder, bytes, ext);
        }
        const fresh = rels.add(rel.type, target_, rel.external);
        moved.set(id, fresh);
        return `r:${kind}="${fresh}"`;
    });
}

function renumberPictures(xml: string): string {
    let id = 1000;
    return xml.replace(/(<wp:docPr\b[^>]*?\bid=")\d+(")/g, (_m, a: string, b: string) => `${a}${id++}${b}`);
}

/**
 * Applies the steps to a Word document. Page numbers are those of the file as it was, whatever the steps before them
 * did, so "replace page 2" and "replace page 3" mean what they say together. `pages` is its rendered text, page by page.
 */
export function editDocx(parts: Parts, pages: string[], steps: EditStep[]): { parts: Parts; notes: string[] } {
    const out: Parts = { ...parts };
    const original = decode(out[DOCUMENT]);
    const body = readBody(original);
    let head = body.head;
    const rels = new Relationships(decode(out[RELS]));
    const section = [...body.children].reverse().find(isSection) ?? '';
    const area = usableArea(section);
    const children = body.children.filter((child) => !isSection(child));
    const owner = pagesOfChildren(children, pages);
    const total = Math.max(pages.length, (owner.at(-1) ?? 0) + 1);
    const notes: string[] = [];

    const removed = new Set<number>();
    const before = new Map<number, string[]>();
    const changed = new Map<number, string>();
    const appended: string[] = [];
    let pictureId = 2000;

    const childrenOfPage = (page: number) => owner.flatMap((p, i) => (p === page - 1 ? [i] : []));

    for (const step of steps) {
        if (step.action === 'remove_pages') {
            for (const page of step.pages) {
                if (page < 1 || page > total) {
                    throw new EditError(`This document has ${total} pages, so there is no page ${page}.`);
                }
                childrenOfPage(page).forEach((i) => removed.add(i));
            }
            notes.push(`Removed page${step.pages.length === 1 ? '' : 's'} ${step.pages.join(', ')}.`);
        } else if (step.action === 'replace_page_with_image') {
            const on = childrenOfPage(step.page);
            if (step.page < 1 || step.page > total) {
                throw new EditError(`This document has ${total} pages, so there is no page ${step.page}.`);
            }
            const image = imageInfo(step.image, step.imageName);
            ensureContentType(out, image.ext, image.contentType);
            const rid = rels.add(IMAGE_REL, addMedia(out, wordMediaFolder, step.image, image.ext));
            const previous = on.length ? children[on[0]! - 1] : undefined;
            const startsOwnPage = !previous || endsPage(previous);
            const picture = pictureParagraph(rid, pictureId++, fit(image, area), step.imageName, !startsOwnPage);
            on.forEach((i) => removed.add(i));
            // The page's own break stays after it, so the next page still starts where it did. A section break is kept
            // when the page goes (below), and starts the next page by itself.
            const lastOfPage = on.at(-1);
            const lastChild = lastOfPage === undefined ? undefined : children[lastOfPage]!;
            const kept = !lastChild || !endsPage(lastChild) || sectionIn(lastChild) ? undefined : textOf(lastChild).trim() ? BREAK_PARAGRAPH : lastChild;
            const at = on[0] ?? children.length;
            before.set(at, [...(before.get(at) ?? []), picture, ...(kept ? [kept] : [])]);
            notes.push(`Page ${step.page} is now only ${step.imageName}.`);
        } else if (step.action === 'append_pages') {
            const source = readBody(decode(step.from[DOCUMENT]));
            const sourceChildren = source.children.filter((child) => !isSection(child));
            const sourceOwner = pagesOfChildren(sourceChildren, step.fromPages);
            const sourceTotal = Math.max(step.fromPages.length, (sourceOwner.at(-1) ?? 0) + 1);
            const wanted = new Set(parsePages(step.pages, sourceTotal).map((page) => page - 1));
            const copied = sourceChildren
                .filter((_, i) => wanted.has(sourceOwner[i]!))
                // A section break in the copy would bring the other document's page set-up: a page break does for it.
                .map((child) => child.replace(/<w:sectPr\b.*?<\/w:sectPr>/gs, ''))
                .map((child) => bringLinks(child, step.from, out, rels));
            const joined = copied.join('');
            head = bringAlong(out, head, step.from, joined);
            appended.push(...copied);
            notes.push(`Added ${wanted.size} page${wanted.size === 1 ? '' : 's'} (${[...wanted].map((p) => p + 1).join(', ')} of ${sourceTotal}) at the end.`);
        } else if (step.action === 'replace_image') {
            const image = imageInfo(step.image, step.imageName);
            let seen = 0;
            let done = false;
            children.forEach((child, index) => {
                if (done || removed.has(index)) {
                    return;
                }
                const text = changed.get(index) ?? child;
                const blips = [...text.matchAll(/<a:blip\b[^>]*r:embed="[^"]+"/g)];
                if (seen + blips.length < step.nth) {
                    seen += blips.length;
                    return;
                }
                const blip = blips[step.nth - seen - 1]!;
                ensureContentType(out, image.ext, image.contentType);
                const rid = rels.add(IMAGE_REL, addMedia(out, wordMediaFolder, step.image, image.ext));
                const drawingStart = text.lastIndexOf('<w:drawing', blip.index!);
                const drawingEnd = text.indexOf('</w:drawing>', blip.index!);
                const drawing = text.slice(drawingStart, drawingEnd);
                const width = Number(/<wp:extent\s+cx="(\d+)"/.exec(drawing)?.[1] ?? area.width);
                const box = { cx: width, cy: Math.round((width * image.height) / image.width) };
                const fitted = box.cy > area.height ? fit(image, area) : box;
                const swapped = drawing
                    .replace(/r:embed="[^"]+"/, `r:embed="${rid}"`)
                    .replace(/<wp:extent\s+cx="\d+"\s+cy="\d+"/, `<wp:extent cx="${fitted.cx}" cy="${fitted.cy}"`)
                    .replace(/(<a:ext\s+)cx="\d+"\s+cy="\d+"/, `$1cx="${fitted.cx}" cy="${fitted.cy}"`);
                changed.set(index, text.slice(0, drawingStart) + swapped + text.slice(drawingEnd));
                done = true;
            });
            if (!done) {
                throw new EditError(`This document has ${seen} pictures, so there is no picture ${step.nth}.`);
            }
            notes.push(`Picture ${step.nth} is now ${step.imageName}.`);
        } else {
            let count = 0;
            const find = escapeXml(step.find);
            children.forEach((child, index) => {
                const text = changed.get(index) ?? child;
                const next = text.replace(/(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g, (whole, open: string, inner: string, close: string) => {
                    if (!inner.includes(find)) {
                        return whole;
                    }
                    count += inner.split(find).length - 1;
                    return `${open}${inner.split(find).join(escapeXml(step.replace))}${close}`;
                });
                if (next !== text) {
                    changed.set(index, next);
                }
            });
            if (!count) {
                throw new EditError(`"${step.find}" was not found as one piece of text. It may be split across formatting: read it with check_document, or use a script for this one.`);
            }
            notes.push(`Replaced "${step.find}" ${count} time${count === 1 ? '' : 's'}.`);
        }
    }

    const built: string[] = [];
    children.forEach((child, index) => {
        built.push(...(before.get(index) ?? []));
        if (!removed.has(index)) {
            built.push(changed.get(index) ?? child);
        } else if (sectionIn(child)) {
            // The page goes, and the section it ended stays: losing it would give the pages before it the wrong set-up.
            built.push(`<w:p><w:pPr>${sectionIn(child)}</w:pPr></w:p>`);
        }
    });
    built.push(...(before.get(children.length) ?? []));
    if (appended.length) {
        const lastHere = built.at(-1);
        if (lastHere && !endsPage(lastHere)) {
            built.push(BREAK_PARAGRAPH);
        }
        built.push(...appended);
    }
    out[DOCUMENT] = strToU8(renumberPictures(`${head}${built.join('')}${section}${body.tail}`));
    out[RELS] = strToU8(rels.toString());
    return { parts: out, notes };
}

const SLIDE_NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

/** The slides of a deck in the order shown: their part names. */
function slideOrder(parts: Parts): { id: string; part: string }[] {
    const presentation = decode(parts['ppt/presentation.xml']);
    const rels = new Relationships(decode(parts['ppt/_rels/presentation.xml.rels']));
    return [...presentation.matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"/g)].map((m) => ({ id: m[1]!, part: `ppt/${rels.find(m[1]!)?.target ?? ''}` }));
}

/** Applies the steps to a PowerPoint deck: a slide becomes only a picture, or goes. */
export function editPptx(parts: Parts, steps: EditStep[]): { parts: Parts; notes: string[] } {
    const out: Parts = { ...parts };
    const slides = slideOrder(out);
    const size = /<p:sldSz\b[^>]*>/.exec(decode(out['ppt/presentation.xml']))?.[0] ?? '';
    const area = { width: Number(/\bcx="(\d+)"/.exec(size)?.[1] ?? 12_192_000), height: Number(/\bcy="(\d+)"/.exec(size)?.[1] ?? 6_858_000) };
    const notes: string[] = [];
    const going: { id: string; part: string }[] = [];
    for (const step of steps) {
        if (step.action === 'replace_page_with_image') {
            const slide = slides[step.page - 1];
            if (!slide) {
                throw new EditError(`This deck has ${slides.length} slides, so there is no slide ${step.page}.`);
            }
            const image = imageInfo(step.image, step.imageName);
            ensureContentType(out, image.ext, image.contentType);
            const folder = slide.part.slice(0, slide.part.lastIndexOf('/'));
            const name = slide.part.slice(slide.part.lastIndexOf('/') + 1);
            const relsPath = `${folder}/_rels/${name}.rels`;
            const rels = new Relationships(decode(out[relsPath]));
            const media = addMedia(out, 'ppt', step.image, image.ext);
            const rid = rels.add(IMAGE_REL, `../${media}`);
            out[relsPath] = strToU8(rels.toString());
            const { cx, cy } = fit(image, area);
            const safe = escapeXml(step.imageName).replace(/"/g, '&quot;');
            out[slide.part] = strToU8(
                `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ${SLIDE_NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:pic><p:nvPicPr><p:cNvPr id="2" name="${safe}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${Math.round((area.width - cx) / 2)}" y="${Math.round((area.height - cy) / 2)}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`,
            );
            notes.push(`Slide ${step.page} is now only ${step.imageName}.`);
        } else if (step.action === 'remove_pages') {
            for (const page of step.pages) {
                const slide = slides[page - 1];
                if (!slide) {
                    throw new EditError(`This deck has ${slides.length} slides, so there is no slide ${page}.`);
                }
                going.push(slide);
            }
            notes.push(`Removed slide${step.pages.length === 1 ? '' : 's'} ${step.pages.join(', ')}.`);
        } else {
            throw new EditError('For a deck this tool replaces a slide with a picture or removes slides. Anything else needs python-pptx.');
        }
    }
    for (const slide of going) {
        let presentation = decode(out['ppt/presentation.xml']);
        presentation = presentation.replace(new RegExp(`<p:sldId\\b[^>]*r:id="${slide.id}"[^>]*/>`), '');
        out['ppt/presentation.xml'] = strToU8(presentation);
        const rels = decode(out['ppt/_rels/presentation.xml.rels']);
        out['ppt/_rels/presentation.xml.rels'] = strToU8(rels.replace(new RegExp(`<Relationship\\b[^>]*\\bId="${slide.id}"[^>]*/>`), ''));
        const types = decode(out['[Content_Types].xml']);
        out['[Content_Types].xml'] = strToU8(types.replace(new RegExp(`<Override\\b[^>]*PartName="/${slide.part}"[^>]*/>`), ''));
        delete out[slide.part];
        const name = slide.part.slice(slide.part.lastIndexOf('/') + 1);
        delete out[`ppt/slides/_rels/${name}.rels`];
    }
    return { parts: out, notes };
}
