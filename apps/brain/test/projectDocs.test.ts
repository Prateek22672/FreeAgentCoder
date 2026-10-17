import { readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC_FILES, searchDocs, splitDocs } from '../lib/projectDocs';

const ROOT = path.resolve(__dirname, '../../..');
const COPY = path.resolve(__dirname, '../lib/projectDocs.json');
const fresh = () => `${JSON.stringify(splitDocs(DOC_FILES.map((source) => ({ source, text: readFileSync(path.join(ROOT, source), 'utf8') }))), null, 1)}\n`;

describe('the project documents the admin agent reads', () => {
    it('splits Markdown by heading and finds the right section', () => {
        const sections = splitDocs([{ source: 'x.md', text: '# Title\nintro\n## Free trial\nA daily allowance on our keys.\n## Fyx\nChores with no model.' }]);
        expect(sections.map((s) => s.heading)).toEqual(['Title', 'Free trial', 'Fyx']);
        expect(searchDocs(sections, 'how does the free trial allowance work')[0]!.heading).toBe('Free trial');
        expect(searchDocs(sections, 'the and of')).toEqual([]);
    });

    it('matches the copy the agent uses (regenerate with UPDATE_DOCS=1)', () => {
        const text = fresh();
        if (process.env.UPDATE_DOCS) writeFileSync(COPY, text, 'utf8');
        expect(readFileSync(COPY, 'utf8').replace(/\r\n/g, '\n')).toBe(text);
    });
});
