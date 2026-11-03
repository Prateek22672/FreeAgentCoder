import { strFromU8, strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { DOC_FIXTURE } from '../lab/release/docFixture';
import { brokenLinks } from './docCheck';
import { editDocx, editPptx, EditError, imageInfo, openPackage, pagesOfChildren, parsePages, savePackage, type EditStep } from './docEdit';

const bytes = (name: string) => new Uint8Array(Buffer.from(DOC_FIXTURE[name]!.slice('base64:'.length), 'base64'));
const report = () => openPackage(bytes('report.docx'));
const template = () => openPackage(bytes('template.docx'));

/** The page texts a renderer would give: the fixture's pages are set by its page breaks. */
const REPORT_PAGES = ['Internship Report', 'DECLARATION', 'CERTIFICATE', 'Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4', 'References'];
const TEMPLATE_PAGES = Array.from({ length: 8 }, (_, i) => `TEMPLATE PAGE ${i + 1}`);

const document = (parts: Record<string, Uint8Array>) => strFromU8(parts['word/document.xml']!);
const words = (parts: Record<string, Uint8Array>) => [...document(parts).matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(' ');

const picture = (name: string) => ({ image: bytes(name), imageName: name });
const realTask = (): EditStep[] => [
    { action: 'replace_page_with_image', page: 2, ...picture('2nd.png') },
    { action: 'replace_page_with_image', page: 3, ...picture('3rd.png') },
    { action: 'append_pages', from: template(), fromPages: TEMPLATE_PAGES, pages: 'last 4' },
];

describe('changing a Word document by page', () => {
    it('does the real task: pages become pictures, and the last 4 of another file go at the end', () => {
        const { parts, notes } = editDocx(report(), REPORT_PAGES, realTask());
        const text = words(parts);
        expect(text).not.toContain('DECLARATION');
        expect(text).not.toContain('CERTIFICATE');
        for (const kept of ['Internship Report', 'Chapter 1', 'Chapter 4', 'References']) {
            expect(text).toContain(kept);
        }
        for (const page of [1, 2, 3, 4]) {
            expect(text).not.toContain(`TEMPLATE PAGE ${page}`);
        }
        for (const page of [5, 6, 7, 8]) {
            expect(text.split(`TEMPLATE PAGE ${page}`).length - 1).toBe(1);
        }
        expect(text.indexOf('References')).toBeLessThan(text.indexOf('TEMPLATE PAGE 5'));
        expect(notes.join(' ')).toContain('Page 2 is now only 2nd.png');
    });

    it('leaves a file Word can open: every picture of the copied pages is brought along', () => {
        const { parts } = editDocx(report(), REPORT_PAGES, realTask());
        expect(brokenLinks(parts)).toEqual([]);
        const again = openPackage(savePackage(parts));
        expect(brokenLinks(again)).toEqual([]);
        expect(strFromU8(again['[Content_Types].xml']!)).toMatch(/Extension="png"/);
        expect(document(again).match(/<a:blip\b/g)!.length).toBe(7 + 4);
    });

    it('puts each picture on its own page, in order, with a new page after each', () => {
        const xml = document(editDocx(report(), REPORT_PAGES, realTask()).parts);
        const first = xml.indexOf('name="2nd.png"');
        const second = xml.indexOf('name="3rd.png"');
        const chapter = xml.indexOf('Chapter 1');
        expect(first).toBeGreaterThan(0);
        expect(first).toBeLessThan(second);
        expect(second).toBeLessThan(chapter);
        expect(xml.slice(first, second)).toMatch(/w:type="page"/);
        expect(xml.slice(second, chapter)).toMatch(/w:type="page"/);
    });

    it('keeps a picture inside the page, whatever its size, and in shape', () => {
        const xml = document(editDocx(report(), REPORT_PAGES, realTask()).parts);
        const [, cx, cy] = /<wp:extent cx="(\d+)" cy="(\d+)"\/><wp:docPr[^>]*name="2nd\.png"/.exec(xml)!;
        const { width, height } = imageInfo(bytes('2nd.png'), '2nd.png');
        expect(Math.abs(Number(cx) / Number(cy) - width / height)).toBeLessThan(0.01);
        expect(Number(cx)).toBeLessThanOrEqual(6.7 * 914_400);
    });

    it('keeps the last section at the very end of the body', () => {
        const xml = document(editDocx(report(), REPORT_PAGES, realTask()).parts);
        expect(xml.lastIndexOf('<w:sectPr')).toBeGreaterThan(xml.lastIndexOf('TEMPLATE PAGE 8'));
        expect(xml.slice(xml.lastIndexOf('</w:sectPr>'))).toBe('</w:sectPr></w:body></w:document>');
    });

    it('removes pages, and leaves nothing of them', () => {
        const text = words(editDocx(report(), REPORT_PAGES, [{ action: 'remove_pages', pages: [2, 3] }]).parts);
        expect(text).not.toContain('DECLARATION');
        expect(text).not.toContain('CERTIFICATE');
        expect(text).toContain('Chapter 1');
    });

    it('reads page numbers from the file as it was, so changes cannot shift each other', () => {
        const removedFirst = words(editDocx(report(), REPORT_PAGES, [{ action: 'remove_pages', pages: [2] }, { action: 'replace_page_with_image', page: 3, ...picture('3rd.png') }]).parts);
        expect(removedFirst).not.toContain('DECLARATION');
        expect(removedFirst).not.toContain('CERTIFICATE');
        expect(removedFirst).toContain('Chapter 1');
    });

    it('changes one picture only, even when the same one is used twice', () => {
        const original = document(report()).match(/r:embed="[^"]+"/g)!;
        expect(original[1]).toBe(original[2]);
        const after = document(editDocx(report(), REPORT_PAGES, [{ action: 'replace_image', nth: 2, ...picture('2nd.png') }]).parts).match(/r:embed="[^"]+"/g)!;
        expect(after[1]).not.toBe(original[1]);
        expect(after[2]).toBe(original[2]);
    });

    it('replaces text', () => {
        expect(words(editDocx(report(), REPORT_PAGES, [{ action: 'replace_text', find: 'Internship Report', replace: 'Final Report' }]).parts)).toContain('Final Report');
        expect(() => editDocx(report(), REPORT_PAGES, [{ action: 'replace_text', find: 'nothing like this', replace: 'x' }])).toThrow(EditError);
    });

    it('says plainly when a page is not there', () => {
        expect(() => editDocx(report(), REPORT_PAGES, [{ action: 'replace_page_with_image', page: 40, ...picture('2nd.png') }])).toThrow(/no page 40/);
        expect(() => editDocx(report(), REPORT_PAGES, [{ action: 'remove_pages', pages: [40] }])).toThrow(/no page 40/);
    });

    it('takes only real pictures', () => {
        expect(() => imageInfo(strToU8('not a picture at all, as you can see'), 'x.png')).toThrow(/not a PNG or JPEG/);
    });
});

describe('which page is which', () => {
    const p = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
    const BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
    const SECTION = '<w:p><w:pPr><w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:pPr></w:p>';

    it('follows the breaks in the file when nothing is rendered', () => {
        expect(pagesOfChildren([p('one'), BREAK, p('two')], [])).toEqual([0, 0, 1]);
    });

    it('counts a page break then a bare section break as one new page, as a real cover ended', () => {
        expect(pagesOfChildren([p('the cover page'), BREAK, SECTION, p('the second page')], ['the cover page', 'the second page'])).toEqual([0, 0, 0, 1]);
    });

    it('follows text that flowed onto the next page with no break at all', () => {
        expect(pagesOfChildren([p('first paragraph here'), p('second paragraph here')], ['first paragraph here', 'second paragraph here'])).toEqual([0, 1]);
    });

    it('is not fooled by the same heading on every page', () => {
        const head = 'Department of Computer Science';
        const pages = [`${head} declaration words`, `${head} certificate words`];
        expect(pagesOfChildren([p(head), p('declaration words'), BREAK, p(head), p('certificate words')], pages)).toEqual([0, 0, 0, 1, 1]);
    });
});

describe('saying which pages', () => {
    it('reads the ways people say it', () => {
        expect(parsePages('last 4', 19)).toEqual([16, 17, 18, 19]);
        expect(parsePages('Last 2 pages', 5)).toEqual([4, 5]);
        expect(parsePages('5-8', 19)).toEqual([5, 6, 7, 8]);
        expect(parsePages('2,3', 19)).toEqual([2, 3]);
        expect(parsePages('7', 19)).toEqual([7]);
    });

    it('refuses what is not there', () => {
        expect(() => parsePages('last 40', 19)).toThrow(/19 pages/);
        expect(() => parsePages('25', 19)).toThrow(/no page 25/);
        expect(() => parsePages('the good ones', 19)).toThrow(/last 4/);
    });
});

describe('changing a deck', () => {
    const deck = () => ({
        '[Content_Types].xml': strToU8('<Types><Override PartName="/ppt/slides/slide1.xml" ContentType="x"/><Override PartName="/ppt/slides/slide2.xml" ContentType="x"/></Types>'),
        'ppt/presentation.xml': strToU8('<p:presentation xmlns:r="r"><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>'),
        'ppt/_rels/presentation.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Type="slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="slide" Target="slides/slide2.xml"/></Relationships>'),
        'ppt/slides/slide1.xml': strToU8('<p:sld><p:cSld><p:spTree>old one</p:spTree></p:cSld></p:sld>'),
        'ppt/slides/slide2.xml': strToU8('<p:sld><p:cSld><p:spTree>old two</p:spTree></p:cSld></p:sld>'),
        'ppt/slides/_rels/slide2.xml.rels': strToU8('<Relationships></Relationships>'),
    });

    it('makes a slide only a picture, and leaves the others', () => {
        const { parts } = editPptx(deck(), [{ action: 'replace_page_with_image', page: 2, ...picture('2nd.png') }]);
        const slide = strFromU8(parts['ppt/slides/slide2.xml']!);
        expect(slide).not.toContain('old two');
        expect(slide).toContain('<p:pic>');
        expect(strFromU8(parts['ppt/slides/slide1.xml']!)).toContain('old one');
        expect(brokenLinks(parts)).toEqual([]);
    });

    it('removes a slide everywhere it is listed', () => {
        const { parts } = editPptx(deck(), [{ action: 'remove_pages', pages: [1] }]);
        expect(parts['ppt/slides/slide1.xml']).toBeUndefined();
        expect(strFromU8(parts['ppt/presentation.xml']!)).not.toContain('rId1');
        expect(strFromU8(parts['[Content_Types].xml']!)).not.toContain('slide1');
    });

    it('says what it cannot do', () => {
        expect(() => editPptx(deck(), [{ action: 'append_pages', from: deck(), fromPages: [], pages: '1' }])).toThrow(/python-pptx/);
        expect(zipSync(deck()).length).toBeGreaterThan(0);
    });
});
