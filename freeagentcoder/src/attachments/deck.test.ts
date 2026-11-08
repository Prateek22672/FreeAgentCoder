import { describe, expect, it } from 'vitest';
import { checkPptx, clashing } from './docCheck';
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

    it('builds the two directions, Signal and Stage, with nothing crowded, cut off or missing', async () => {
        const slides = [
            { layout: 'title', label: 'Housing analysis', subtitle: 'A flat bought with a loan, against renting and investing.', cards: [{ heading: 'Rent and invest', label: '12% return', text: 'Rent rising 5%.' }, { heading: 'Buy a flat', label: '8.5% loan', text: 'Value grows 6%.' }] },
            { layout: 'section', title: 'The problem', subtitle: 'One teacher for forty students.' },
            { layout: 'big_number', title: 'Students per teacher', number: '40:1', label: 'Nobody gets a question answered twice.', detail: 'State schools, 2025.', source: 'UDISE+ 2024-25' },
            { layout: 'quote', quote: 'I stopped asking in class. I was always the slow one.', by: 'Meena, class 9' },
            { layout: 'takeaways', title: 'What it means', points: ['One', 'Two'] },
        ];
        for (const theme of ['signal', 'stage'] as const) {
            const spec = { ...deck(slides as DeckSpec['slides']), theme, entities: ['Rent and invest', 'Buy a flat'] };
            expect(deckProblems(spec).errors).toEqual([]);
            const { bytes, missing, crowded } = await buildDeck(spec, '.');
            expect({ theme, missing, crowded }).toEqual({ theme, missing: [], crowded: [] });
            expect(checkPptx(bytes).problems).toEqual([]);
        }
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

/** The two overlaps in a real deck: a big number at a fixed size, and six reasons beside a picture, each over the next rule. */
describe('make_deck never draws text that runs into what is below it', () => {
    const reason = (heading: string) => ({ heading, text: `${heading}: a reason long enough to need two lines beside a picture, which is where it ran over the next rule in a real deck.` });
    const sixReasons = ['Compounding', 'No sunk costs', 'No upkeep', 'Liquidity', 'Diversification', 'Rebalancing'].map(reason);

    it('sizes a big number to its width: "₹27–35 Lakh" beside a picture fits on one line', async () => {
        const { crowded } = await buildDeck(deck([{ layout: 'big_number', title: 'The bottom line', number: '₹27–35 Lakh', label: 'Mutual fund advantage', imageNote: 'a house' }]), '.');
        expect(crowded).toEqual([]);
    });

    it('gives text that cannot fit beside its picture the whole width, instead of letting it overflow', async () => {
        expect(fitFont([sixReasons[0]!.text], 6.5, 0.19, 15, 10, 0)).toBe(10);
        const { crowded } = await buildDeck(deck([{ layout: 'steps', title: 'Why mutual funds win', steps: sixReasons, imageNote: 'a growth chart' }]), '.');
        expect(crowded).toEqual([]);
    });

    it('names a slide whose text does not fit even across the whole width, so the model shortens it', async () => {
        const essay = sixReasons.map((r) => ({ ...r, text: r.text.repeat(8) }));
        const { crowded } = await buildDeck(deck([{ layout: 'steps', title: 'Why mutual funds win', steps: essay }]), '.');
        expect(crowded).toHaveLength(1);
        expect(crowded[0]).toMatch(/^slide 1 \(steps\)/);
    });
});

describe('the analysis layouts', () => {
    const analysis = (slides: DeckSpec['slides']): DeckSpec => ({ path: 'a.pptx', title: 'House or fund', theme: 'analysis', entities: ['Person A: House', 'Person B: Mutual fund'], footer: 'Illustrative, not advice.', slides });

    it('builds figures, a comparison, bars and assumptions without crowding', async () => {
        const spec = analysis([
            { layout: 'kpis', title: 'What Vizag data says', kpis: [{ label: 'Prices, last year', value: '+14.5%', note: 'Magicbricks, Q1 2026' }, { label: 'Rental yield', value: '2.5–4%', note: 'a year' }] },
            { layout: 'comparison', title: 'The house starts ₹7.5 lakh behind', comparison: { columns: ['Person A: House', 'Person B: Mutual fund'], rows: [{ label: 'Stamp duty (5%)', values: ['₹5.0 L', '₹0'] }, { label: 'Charges on day one', values: ['₹7.5 L', '₹0'], total: true }] } },
            { layout: 'bars', title: 'After all costs, the fund is ₹32 lakh ahead', bars: { items: [{ label: 'House, base case', value: 1.47, display: '₹1.47 Cr' }, { label: 'Mutual fund at 12%', value: 1.79, display: '₹1.79 Cr' }], reference: { label: 'Money put in', value: 1.075 } }, kpis: [{ label: 'To catch up', value: '12.2%', note: 'house growth a year' }], source: 'Model' },
            { layout: 'chart', title: 'The fund pulls ahead every year', chart: { type: 'line', prefix: '₹', suffix: ' Cr', categories: ['Start', 'Year 5'], series: [{ name: 'Mutual fund at 12%', values: [1.075, 1.895] }, { name: 'House, base case', values: [1, 1.525] }] }, kpis: [{ label: 'Fund, year 5', value: '₹1.90 Cr' }], source: 'Model' },
            { layout: 'assumptions', title: 'How the numbers were built', assumptions: [{ label: 'Registration', text: '7.5% = 5% + 1% + 1.5%' }, { label: 'Fund', text: '12% a year after charges' }], items: ['IGRS Andhra Pradesh duty calculator, 2026'] },
        ]);
        expect(deckProblems(spec).errors).toEqual([]);
        const { bytes, crowded } = await buildDeck(spec, '.');
        expect(crowded).toEqual([]);
        expect(checkPptx(bytes).problems).toEqual([]);
    });

    it('turns what models write into the new layouts', () => {
        const fixed = repairDeck({ slides: [
            { layout: 'compare', title: 'x', table: { columns: ['', 'House', 'Fund'], rows: [['Value', '₹1.47 Cr', '₹1.79 Cr'], ['Total costs', '₹20 L', '₹10 L']] } },
            { layout: 'metrics', title: 'y', kpis: [{ label: 'a', number: '1%' }, { heading: 'b', value: '2%', text: 'why' }] },
            { layout: 'chart', title: 'z', bars: [{ name: 'House', value: '1.47' }] },
            { layout: 'methodology', title: 'w', points: ['Fund: 12% a year', 'Tax: 12.5% above ₹1.25 L'], sources: ['IGRS AP, 2026'] },
        ] }) as unknown as DeckSpec;
        expect(fixed.slides.map((s) => s.layout)).toEqual(['comparison', 'kpis', 'bars', 'assumptions']);
        expect(fixed.slides[0]!.comparison).toEqual({ columns: ['House', 'Fund'], rows: [{ label: 'Value', values: ['₹1.47 Cr', '₹1.79 Cr'] }, { label: 'Total costs', values: ['₹20 L', '₹10 L'], total: true }] });
        expect(fixed.slides[1]!.kpis).toEqual([{ label: 'a', value: '1%', note: undefined }, { label: 'b', value: '2%', note: 'why' }]);
        expect(fixed.slides[2]!.bars!.items[0]).toEqual({ label: 'House', value: 1.47, display: undefined, light: undefined });
        expect(fixed.slides[3]!.assumptions).toEqual([{ label: 'Fund', text: '12% a year' }, { label: 'Tax', text: '12.5% above ₹1.25 L' }]);
        expect(fixed.slides[3]!.items).toEqual(['IGRS AP, 2026']);
    });

    it('keeps a comparison written as two lists as two columns', () => {
        const fixed = repairDeck({ slides: [{ layout: 'comparison', title: 'x', left: ['a'], right: ['b'] }] }) as unknown as DeckSpec;
        expect(fixed.slides[0]!.layout).toBe('two_columns');
    });

    it('asks an analysis deck for charts and assumptions instead of photos', () => {
        const { advice } = deckProblems(analysis([{ layout: 'bullets', title: 'Why', points: ['a'], imageNote: 'a house' }]));
        expect(advice.join(' ')).toMatch(/no decorative photos/);
        expect(advice.join(' ')).toMatch(/add a chart/);
        expect(advice.join(' ')).toMatch(/assumptions slide/);
    });
});

describe('the check of the rendered pages', () => {
    const run = (text: string, x: number, y: number, w = 120, h = 14) => ({ text, x, y, w, h });

    it('finds text printed over other text, and leaves a paragraph and a row of words alone', () => {
        // "₹27–35 Lakh" printed across "MF Advantage", as in a real deck.
        expect(clashing(run('Lakh', 300, 260, 90, 40), run('MF Advantage', 290, 250, 140, 18))).toBe(true);
        expect(clashing(run('first line of a list', 60, 300), run('second line of a list', 60, 283))).toBe(false);
        expect(clashing(run('Stamp duty', 60, 300), run('₹5.0 L', 200, 300))).toBe(false);
        expect(clashing(run('one point', 60, 300), run('the next point', 70, 293))).toBe(true);
    });
});

describe('an outline that asks for more than a slide holds', () => {
    it('splits it instead of refusing, keeps figures to figures, and builds a .pdf path as the deck', () => {
        const kpi = (n: number) => ({ label: `Figure ${n}`, value: `${n}%` });
        const fixed = repairDeck({
            path: 'presentations/house_vs_fund.pdf',
            title: 'House or fund',
            theme: 'analysis',
            slides: [
                { layout: 'kpis', title: 'The numbers', subtitle: 'INPUTS', kpis: [1, 2, 3, 4, 5, 6, 7, 8].map(kpi) },
                { layout: 'bars', title: 'After tax', bars: { items: [{ label: 'House', value: 1.28 }, { label: 'Fund', value: 1.6 }] }, kpis: [kpi(1), kpi(2), kpi(3), { label: 'Stress', value: 'MF still ahead by ~Rs 10 L' }] },
                { layout: 'assumptions', title: 'Assumptions', assumptions: Array.from({ length: 15 }, (_, i) => ({ label: `A${i}`, text: 'x' })), items: ['IGRS Andhra Pradesh, 2026'] },
            ],
        }) as unknown as DeckSpec;
        expect(fixed.path).toBe('presentations/house_vs_fund');
        expect(fixed.slides.map((s) => s.layout)).toEqual(['kpis', 'kpis', 'bars', 'assumptions', 'assumptions', 'assumptions']);
        expect(fixed.slides[1]!.subtitle).toBe('INPUTS · CONTINUED');
        expect(fixed.slides[2]!.kpis).toHaveLength(3);
        expect(fixed.slides[2]!.notes).toContain('Stress');
        expect(fixed.slides[2]!.source).toMatch(/model/);
        expect(fixed.slides[5]!.items).toEqual(['IGRS Andhra Pradesh, 2026']);
        expect(deckProblems(fixed).errors).toEqual([]);
        const tidy = repairDeck({ slides: [{ layout: 'kpis', title: 't', kpis: [{ label: 'Property tax', value: '20% w/ indexation' }, { label: 'Stress', value: 'MF still ahead by ~Rs 10 L' }] }] }) as unknown as DeckSpec;
        expect(tidy.slides[0]!.kpis).toEqual([{ label: 'Property tax', value: '20%', note: 'w/ indexation' }, { label: 'Stress', value: '~Rs 10 L', note: 'MF still ahead by ~Rs 10 L' }]);
    });
});

describe('one colour for each thing compared', () => {
    it('knows a mutual fund written as MF, as a word of its own', async () => {
        const { entityColor, entityKeys } = await import('./deck');
        const entities = [
            { keys: entityKeys('Person A: House'), color: 'C2541A' },
            { keys: entityKeys('Person B: Mutual Fund'), color: '1F7A6D' },
        ];
        expect(entityColor(entities, 'MF (base) at year 5')).toBe('1F7A6D');
        expect(entityColor(entities, 'House (base) at year 5')).toBe('C2541A');
        expect(entityColor(entities, 'Gap at year 5')).toBeUndefined();
        expect(entityColor(entities, 'mfg costs')).toBeUndefined();
    });
});

describe('a deck that is built, not refused', () => {
    it('builds bars below zero and a long callout, and only advises about lengths', async () => {
        const { applyChange } = await import('./deck');
        const spec: DeckSpec = {
            path: 'a.pptx',
            title: 'House or fund',
            theme: 'analysis',
            entities: ['House', 'Mutual fund'],
            slides: [
                {
                    layout: 'bars',
                    title: 'Where the answer flips',
                    bars: { items: [{ label: 'Mutual fund ahead, base case', value: 12.5, display: '₹12.5 L' }, { label: 'Mutual fund ahead, early crash', value: -3.2, display: '−₹3.2 L' }] },
                    callout: 'A sharp early crash in the fund, 20% in the first year, flips the result: the house ends ahead by about three lakh rupees, so the order of returns matters as much as their average, which is why a fund needs time.',
                    source: 'Model',
                },
            ],
        };
        const { errors, advice } = deckProblems(spec);
        expect(errors).toEqual([]);
        expect(advice.join(' ')).toMatch(/callout has \d+ characters/);
        const { crowded } = await buildDeck(spec, '.');
        expect(crowded).toEqual([]);
        const slides: unknown[] = JSON.parse(JSON.stringify(spec.slides));
        expect(applyChange(slides, { slide: 1, field: 'bars.items.1.value', value: -2 })).toBeUndefined();
        expect((slides[0] as SlideLike).bars.items[1].value).toBe(-2);
        expect(applyChange(slides, { slide: 3, field: 'title', value: 'x' })).toMatch(/no slide 3/);
        expect(applyChange(slides, { slide: 1, field: 'remove' })).toBeUndefined();
        expect(slides).toEqual([]);
    });
});
type SlideLike = { bars: { items: { value: number }[] } };

describe('two columns with more points than fit', () => {
    it('become two slides, each column split evenly', () => {
        const points = (side: string) => Array.from({ length: 8 }, (_, i) => `${side} point ${i + 1}`);
        const fixed = repairDeck({ slides: [{ layout: 'two_columns', title: 'The set-up', subtitle: 'SET-UP', left: { heading: 'House', points: points('House') }, right: { heading: 'Fund', points: points('Fund') } }] }) as unknown as DeckSpec;
        expect(fixed.slides).toHaveLength(2);
        expect(fixed.slides.map((s) => s.left!.points.length)).toEqual([4, 4]);
        expect(fixed.slides[1]!.subtitle).toBe('SET-UP · CONTINUED');
        expect(deckProblems({ ...fixed, title: 't' }).errors).toEqual([]);
    });
});
