import { describe, expect, it } from 'vitest';

/**
 * VS Code's extension host, as it is: a navigator with a getter that gives undefined, and no setter. pdf.js cannot load
 * there unless it is helped, and this file imports it for the first time after setting that up, as the host does.
 */
const hostNavigator = { get: () => undefined, configurable: true };
Object.defineProperty(globalThis, 'navigator', hostNavigator);

const { checkPdf, pageList } = await import('./docCheck');
const { extractPdf } = await import('./pdf');

const PDF = new TextEncoder().encode(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R 6 0 R]/Count 2>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 43>>stream
BT /F1 18 Tf 20 200 Td (DECLARATION) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
6 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]/Contents 7 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
7 0 obj<</Length 42>>stream
BT /F1 18 Tf 20 200 Td (CERTIFICATE) Tj ET
endstream endobj
trailer<</Root 1 0 R>>
`);

describe('reading a PDF inside VS Code', () => {
    it('loads pdf.js, and reads the file', async () => {
        const read = await extractPdf(PDF, 10_000);
        expect(read.kind === 'text' || read.kind === 'needs-vision').toBe(true);
        expect((await checkPdf(PDF)).summary).toMatch(/^2 pages/);
    });

    it('lists what is on each page', async () => {
        expect(await pageList(PDF)).toEqual(['Page 1: "DECLARATION"', 'Page 2: "CERTIFICATE"']);
    });

    it('gives the host its own navigator back, as other extensions share it', () => {
        const held = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
        expect(held?.get).toBe(hostNavigator.get);
        expect(held?.set).toBeUndefined();
    });
});
