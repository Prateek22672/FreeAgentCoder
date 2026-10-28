import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkDocx, checkPptx, checkXlsx } from './docCheck';

const fixture = (name: string) => new Uint8Array(readFileSync(path.join(__dirname, 'fixtures', name)));

describe('check_document', () => {
    it('finds empty placeholders, empty slides and tiny text in a deck', () => {
        const report = checkPptx(fixture('bad.pptx'));
        expect(report.summary).toMatch(/^3 slides/);
        expect(report.problems.join('\n')).toMatch(/empty content placeholder/);
        expect(report.problems.join('\n')).toMatch(/Slide 2 is nearly empty/);
        expect(report.problems.join('\n')).toMatch(/under 12 pt/);
    });

    it('passes a well-made deck and document', () => {
        expect(checkPptx(fixture('review.pptx')).problems).toEqual([]);
        expect(checkDocx(fixture('falcon.docx')).problems).toEqual([]);
    });

    it('finds blank-paragraph spacing and leftover placeholder text in a document', () => {
        const problems = checkDocx(fixture('bad.docx')).problems.join('\n');
        expect(problems).toMatch(/Lorem ipsum/);
        expect(problems).toMatch(/empty paragraphs \(up to 5 in a row\)/);
    });

    it('passes a workbook made the way the guide asks: numbers, formulas, a frozen header, widths, a table and a chart', () => {
        const report = checkXlsx(fixture('sales.xlsx'));
        expect(report.problems).toEqual([]);
        expect(report.summary).toBe('2 sheets (Summary, Sales), 171 filled cells, 34 formulas, 1 chart, 1 table');
    });

    it('finds what goes wrong in a workbook a script wrote carelessly', () => {
        const problems = checkXlsx(fixture('sales-bad.xlsx')).problems.join('\n');
        expect(problems).toMatch(/Report!E4 shows #DIV\/0!/);
        expect(problems).toMatch(/Report!E2: the formula's F2:F20 is empty/);
        expect(problems).toMatch(/Report!E3: the formula uses sheet "Forecast", which this workbook does not have/);
        expect(problems).toMatch(/64 figures are stored as text \(B2 "1,200.50", C2 "900.00"\)/);
        expect(problems).toMatch(/Report!A34 "Total": its figures are typed in/);
        expect(problems).toMatch(/header scrolls away/);
        expect(problems).toMatch(/column D is at the default width/);
        expect(problems).toMatch(/Sheet "Notes" is empty/);
    });
});
