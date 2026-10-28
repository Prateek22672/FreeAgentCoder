import { describe, expect, it } from 'vitest';
import { checkPptx } from './docCheck';
import { buildDeck, deckProblems, fitFont, repairDeck, type DeckSpec } from './deck';

const deck = (slides: DeckSpec['slides']): DeckSpec => ({ path: 'a.pptx', title: 'Is AI an advantage for humans?', slides });

describe('make_deck refuses an outline that would make a weak deck', () => {
    it('does not chart made-up figures (a real deck charted invented "impact scores")', () => {
        const { errors } = deckProblems(
            deck([{ layout: 'chart', title: 'AI impact areas', chart: { type: 'column', categories: ['Healthcare', 'Education'], series: [{ name: 'Impact score', values: [85, 78] }] } }]),
        );
        expect(errors.join(' ')).toMatch(/source: where the figures come from.*use cards or two_columns/);
    });

    it('keeps slides short and the data consistent', () => {
        const { errors } = deckProblems(
            deck([
                { layout: 'bullets', title: 'Too much', points: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] },
                { layout: 'chart', title: 'Mismatch', source: 'WEF 2025', chart: { type: 'bar', categories: ['a', 'b', 'c'], series: [{ name: 's', values: [1, 2] }] } },
                { layout: 'cards', title: 'One card', cards: [{ heading: 'only', text: 'one' }] },
            ]),
        );
        expect(errors.filter((e) => !e.includes('is written like this'))).toEqual([
            expect.stringContaining('7 points; at most 6'),
            expect.stringContaining('needs one number for each of the 3 categories'),
            expect.stringContaining('needs 2 to 4 cards'),
        ]);
    });

    it('advises varied layouts and a picture', () => {
        const { advice } = deckProblems(deck([1, 2, 3, 4].map((i) => ({ layout: 'bullets' as const, title: `Slide ${i}`, points: ['a'] }))));
        expect(advice.join(' ')).toMatch(/all use bullets: vary the layouts/);
        expect(advice.join(' ')).toMatch(/find_image/);
    });
});

describe('the deck it builds', () => {
    it('sizes text to fit its box', () => {
        expect(fitFont(['short'], 6, 4, 24, 14)).toBe(24);
        expect(fitFont([Array(40).fill('a long sentence of words').join(' ')], 6, 2, 24, 14)).toBe(14);
    });

    it('is a widescreen deck with every layout, a native chart and labelled frames for missing pictures', async () => {
        const spec = deck([
            { layout: 'title', subtitle: 'Both sides, then a verdict' },
            { layout: 'cards', title: 'Where we meet AI', cards: [{ heading: 'Health', text: 'Reads scans' }, { heading: 'Work', text: 'Routine tasks' }, { heading: 'Learning', text: 'Tutoring' }] },
            { layout: 'two_columns', title: 'It cuts both ways', left: { heading: 'Advantages', points: ['Earlier diagnosis'] }, right: { heading: 'Disadvantages', points: ['Bias'] } },
            { layout: 'big_number', title: 'Work feels it first', number: '40%', label: 'of jobs are exposed to AI', source: 'IMF, January 2024' },
            { layout: 'chart', title: 'More jobs created than lost', chart: { type: 'column', categories: ['Created', 'Displaced'], series: [{ name: 'Millions', values: [170, 92] }] }, takeaway: 'A net gain of 78 million', source: 'WEF Future of Jobs Report 2025' },
            { layout: 'timeline', title: 'How AI got here', steps: [{ label: '1956', text: 'Dartmouth' }, { label: '1997', text: 'Deep Blue' }, { label: '2022', text: 'ChatGPT' }] },
            { layout: 'bullets', title: 'Rules, not panic', points: ['Test for bias'], imageNote: 'people reviewing an AI system' },
            { layout: 'quote', quote: 'A quote', by: 'Someone' },
            { layout: 'takeaways', title: 'It depends on us', points: ['One', 'Two'] },
            { layout: 'sources', items: ['IMF 2024', 'WEF 2025'] },
        ]);
        expect(deckProblems(spec).errors).toEqual([]);
        const { bytes, missing } = await buildDeck(spec, '.');
        expect(missing).toEqual(['people reviewing an AI system']);
        const report = checkPptx(bytes);
        expect(report.summary).toMatch(/^10 slides, .* 13\.33 × 7\.50 in$/);
        expect(report.problems).toEqual([]);
    });
});

describe('Gamma-style layouts', () => {
    it('checks tables, steps and galleries before building', () => {
        const { errors } = deckProblems(
            deck([
                { layout: 'table', title: 'Risks', table: { columns: ['Risk', 'Remedy'], rows: [['Bias', 'Test it', 'extra']] } },
                { layout: 'steps', title: 'Steps', steps: [{ text: 'no heading' }] },
                { layout: 'gallery', title: 'Examples', gallery: [{ heading: 'One', text: 'only one' }] },
                { layout: 'quote', quote: 'Words', title: 'q' },
            ]),
        );
        expect(errors.join('\n')).toMatch(/row 1 has 3 cells for 2 columns/);
        expect(errors.join('\n')).toMatch(/needs 2 to 6 steps/);
        expect(errors.join('\n')).toMatch(/needs 2 to 4 gallery items/);
        expect(errors.join('\n')).toMatch(/by: who said it/);
    });

    it('builds pictures that fill a side, icon cards, tables, steps, galleries and a closing slide without layout problems', async () => {
        const spec = deck([
            { layout: 'title', imageNote: 'a person and a robot shaking hands', label: 'Debate' },
            { layout: 'cards', subtitle: 'Where we meet it', title: 'AI is already everywhere', cards: [{ icon: 'stethoscope', heading: 'Health', text: 'Reads scans earlier' }, { icon: 'briefcase', heading: 'Work', text: 'Routine tasks' }, { icon: 'nope', heading: 'Learning', text: 'Tutoring' }, { heading: 'Life', text: 'Maps' }] },
            { layout: 'table', title: 'Risks have remedies', table: { columns: ['Risk', 'Problem', 'Remedy'], rows: [['Bias', 'Unfair patterns', 'Test first'], ['Privacy', 'Data collected', 'User control']] } },
            { layout: 'steps', title: 'Four choices', steps: [{ heading: 'Rules', text: 'Laws' }, { heading: 'Skills', text: 'Retraining' }], imageNote: 'a classroom', callout: 'Final thought: it is up to us.' },
            { layout: 'gallery', title: 'Three examples', gallery: [{ heading: 'A', text: 'a', imageNote: 'one' }, { heading: 'B', text: 'b', imageNote: 'two' }, { heading: 'C', text: 'c', imageNote: 'three' }] },
            { layout: 'closing', title: 'AI is an advantage when people steer it.', subtitle: 'Thank you' },
        ]);
        spec.theme = 'editorial';
        expect(deckProblems(spec).errors).toEqual([]);
        expect(deckProblems(spec).advice.join(' ')).toMatch(/there is no icon "nope"/);
        const { bytes, missing } = await buildDeck(spec, '.');
        expect(missing).toEqual(['a person and a robot shaking hands', 'a classroom', 'one', 'two', 'three']);
        expect(checkPptx(bytes).problems).toEqual([]);
    });
});

describe('outlines with the slips a real model made', () => {
    it('puts gallery items written as items, a missing label, timeline strings and plain columns right', async () => {
        const { repairDeck } = await import('./deck');
        const fixed = repairDeck({
            path: 'a.pptx',
            title: 'AI',
            slides: [
                { layout: 'gallery', title: 'Healthcare', items: [{ title: 'Scans', description: 'Read in seconds' }, { title: 'Drugs', description: 'Found faster' }] },
                { layout: 'big_number', title: 'Verdict', number: 40, detail: 'Of jobs are exposed. Some gain.', source: 'IMF 2024' },
                { type: 'history', title: 'How AI got here', points: ['1956: Dartmouth', '1997: Deep Blue', '2022: ChatGPT'] },
                { layout: 'comparison', title: 'Both sides', left: ['Faster diagnosis'], right: ['Bias'] },
                { layout: 'cards', title: 'Where', points: ['Health: reads scans', 'Work: routine tasks'] },
                { layout: 'sources', items: [{ title: 'IMF', url: 'imf.org' }] },
            ],
        }) as unknown as DeckSpec;
        expect(deckProblems(fixed).errors).toEqual([]);
        expect(fixed.slides[0]!.gallery![0]).toMatchObject({ heading: 'Scans', text: 'Read in seconds' });
        expect(fixed.slides[1]!.label).toBe('Of jobs are exposed.');
        expect(fixed.slides[2]).toMatchObject({ layout: 'timeline', steps: [{ label: '1956', text: 'Dartmouth' }, { label: '1997', text: 'Deep Blue' }, { label: '2022', text: 'ChatGPT' }] });
        expect(fixed.slides[3]!.left).toEqual({ heading: 'Advantages', points: ['Faster diagnosis'] });
        expect(fixed.slides[5]!.items).toEqual(['IMF: imf.org']);
    });

    it('shows how a slide is written when it still cannot be built', () => {
        const { errors } = deckProblems(deck([{ layout: 'gallery', title: 'Only one', gallery: [{ heading: 'x', text: 'y' }] }]));
        expect(errors.join('\n')).toContain('Slide 1 is written like this: { layout: "gallery", title, gallery: [{ heading, text, image }] }');
    });
});

describe('the combined layouts of Gamma decks', () => {
    it('builds a tagged table, a quote beside panels, a line of stages and a photo band', async () => {
        // Written the way models write them: a case study's panels as cards, a framework's stages as steps, matrix rows as lists.
        const spec = repairDeck({
            path: 'a.pptx',
            title: 'Workplace communication',
            slides: [
                { layout: 'tagged_table', title: 'Hybrid work amplifies small gaps', legend: ['Risk', 'Fix'], table: { columns: ['Domain', 'Breakdown', 'Countermeasure'], rows: [['Context', 'Fragmented: context scatters across chat and email', 'Explicit: name the owner and the next step'], ['Silence', 'Misread: silence reads as agreement', 'Conventions: acknowledge at once']] } },
                { layout: 'case_study', title: 'The update that lands badly', label: 'Slack · 4:45 PM', quote: 'We need this fixed today.', by: 'The designer is offline.', cards: [{ tag: 'Prompt 01', heading: 'What is unclear?', text: 'No owner, no criteria.' }, { tag: 'Prompt 02', heading: 'Which channel?', text: 'A short huddle, then a ticket.' }] },
                { layout: 'framework', title: 'Use the CLEAR loop', steps: [{ label: 'Stage 1', heading: 'Clarify', text: 'State the decision needed.' }, { label: 'Stage 2', heading: 'Listen', text: 'Ask open questions.' }, { label: 'Stage 3', heading: 'Execute', text: 'Close the loop in writing.' }], callout: 'Principle: never assume alignment.' },
                { layout: 'banner', title: 'Limits of solar thermal', imageNote: 'solar collectors on a roof', cards: [{ heading: 'Geography', text: 'Needs direct sun.' }, { heading: 'Cost', text: 'High at the start.' }] },
            ],
        }) as unknown as DeckSpec;
        expect(spec.slides.map((sl) => sl.layout)).toEqual(['matrix', 'quote_panels', 'stages', 'banner']);
        expect(spec.slides[0]!.matrix!.rows[0]).toEqual({ tag: 'Context', cells: [{ heading: 'Fragmented', text: 'context scatters across chat and email' }, { heading: 'Explicit', text: 'name the owner and the next step' }] });
        expect(spec.slides[1]!.panels![1]).toEqual({ tag: 'Prompt 02', heading: 'Which channel?', text: 'A short huddle, then a ticket.' });
        expect(spec.slides[2]!.stages![0]).toEqual({ tag: 'Stage 1', heading: 'Clarify', text: 'State the decision needed.' });
        expect(deckProblems(spec).errors).toEqual([]);
        const { bytes, missing } = await buildDeck(spec, '.');
        expect(missing).toEqual(['solar collectors on a roof']);
        expect(checkPptx(bytes).summary).toMatch(/^4 slides, /);
    });

    it('says what each one needs', () => {
        const { errors } = deckProblems(
            deck([
                { layout: 'matrix', title: 'Gaps', matrix: { columns: ['Domain', 'Breakdown'], rows: [{ tag: '', cells: [{ heading: 'One' }, { heading: 'Two' }] }] } },
                { layout: 'quote_panels', title: 'Case', panels: [{ heading: 'Only', text: 'one' }] },
                { layout: 'stages', title: 'Loop', stages: [{ heading: 'One', text: 'a' }, { heading: 'Two', text: 'b' }] },
                { layout: 'banner', title: 'Band', cards: [{ heading: 'a', text: 'b' }, { heading: 'c', text: 'd' }] },
            ]),
        );
        const said = errors.join(' ');
        expect(said).toContain('needs 2 to 5 matrix rows');
        expect(said).toContain('row 1 needs a tag');
        expect(said).toContain('row 1 needs 1 cells, one for each column after the tags');
        expect(said).toContain('Slide 2 (quote_panels): needs the quote');
        expect(said).toContain('needs 2 to 4 panels');
        expect(said).toContain('needs 3 to 5 stages');
        expect(said).toContain('needs image (a file) or imageNote for the band across the top');
    });
});
