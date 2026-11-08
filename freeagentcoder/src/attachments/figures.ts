import type { DeckSpec } from './deck';

/**
 * Every figure on an analysis deck should come from the model that worked it out. A real deck's model had the weak
 * case at "MF ahead by ₹10.7 L"; its slide said "House by ₹21 L", and the strong case took the weak one's figure.
 * Claude finds such slips by reading its own pages back; this reads the outline's figures and looks each one up in
 * the model's output.
 */

/** A figure as a slide shows it, and the values it may stand for (₹1.25 Cr is 1.25 and 12,500,000). */
export interface Figure {
    slide: number;
    text: string;
    values: number[];
    /** Half the last shown digit: ₹1.25 Cr may be anything from ₹1.245 Cr to ₹1.255 Cr. */
    slack: number[];
}

const MONEY = /(?:₹|\bRs\.?|\bINR)\s*([\d,]*\.?\d+)\s*(crores?|cr\b|lakhs?|lacs?|l\b|k\b|thousand|m\b|mn\b|million|bn\b|billion)?/gi;
const PERCENT = /([\d,]*\.?\d+)\s*%/g;
const UNIT: Record<string, number> = { cr: 1e7, crore: 1e7, crores: 1e7, l: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, bn: 1e9, billion: 1e9 };

const halfStep = (digits: string) => {
    const decimals = (digits.split('.')[1] ?? '').length;
    return 0.5 * 10 ** -decimals;
};

/** The figures in one piece of slide text. */
export function figuresIn(text: string, slide: number): Figure[] {
    const found: Figure[] = [];
    // A range or an approximation ("~₹2-3 L", "₹1.5–3 L") is an estimate the slide states as one, not a result.
    const loose = (m: RegExpMatchArray) => /[~≈]\s*$/.test(text.slice(0, m.index)) || /^\s*[-–]\s*\d/.test(text.slice(m.index! + m[0].length)) || /\d\s*[-–]\s*$/.test(text.slice(0, m.index));
    for (const m of text.matchAll(MONEY)) {
        if (loose(m)) {continue;}
        const digits = m[1]!.replace(/,/g, '');
        const unit = UNIT[(m[2] ?? '').toLowerCase()] ?? 1;
        const n = Number(digits);
        if (!Number.isFinite(n) || n === 0) {continue;}
        found.push({ slide, text: m[0].trim(), values: [n * unit, n], slack: [halfStep(digits) * unit, halfStep(digits)] });
    }
    for (const m of text.matchAll(PERCENT)) {
        if (loose(m)) {continue;}
        const digits = m[1]!.replace(/,/g, '');
        const n = Number(digits);
        if (!Number.isFinite(n) || n === 0) {continue;}
        found.push({ slide, text: m[0].trim(), values: [n, n / 100], slack: [halfStep(digits), halfStep(digits) / 100] });
    }
    return found;
}

/** The figures a deck states as results: titles, figure cards, table cells, bar labels and big numbers (not prose, notes or sources). */
export function deckFigures(spec: DeckSpec): Figure[] {
    const out: Figure[] = [];
    spec.slides.forEach((s, i) => {
        const n = i + 1;
        const texts = [
            s.title,
            s.number,
            ...(s.kpis ?? []).map((k) => k.value),
            ...(s.comparison?.rows ?? []).flatMap((r) => r.values),
            ...(s.bars?.items ?? []).map((b) => b.display),
        ];
        for (const t of texts) {
            if (t) {out.push(...figuresIn(t, n));}
        }
    });
    return out;
}

/**
 * Every number in the model's output, and those in its formatted strings ("₹1.25 Cr"). A series (a value for each
 * year) counts by its last value only: thirty figures between ₹1 Cr and ₹2 Cr would match almost any slip by chance.
 * When the output has a `deck` section (every figure the slides show, as they show it), only that counts.
 */
export function modelNumbers(output: unknown): number[] {
    const out: number[] = [];
    const walk = (v: unknown): void => {
        if (typeof v === 'number' && Number.isFinite(v)) {
            out.push(v);
        } else if (typeof v === 'string') {
            for (const f of figuresIn(v, 0)) {out.push(f.values[0]!);}
            const plain = Number(v.replace(/,/g, ''));
            if (v.trim() && Number.isFinite(plain)) {out.push(plain);}
        } else if (Array.isArray(v)) {
            (v.length > 3 && v.every((x) => typeof x === 'number') ? v.slice(-1) : v).forEach(walk);
        } else if (v && typeof v === 'object') {
            Object.values(v).forEach(walk);
        }
    };
    const deck = output && typeof output === 'object' && !Array.isArray(output) ? (output as Record<string, unknown>).deck : undefined;
    walk(deck && typeof deck === 'object' ? deck : output);
    return out;
}

/**
 * The figures the model's output does not contain, at the precision each is shown (an input given as 0.12 is 12%).
 * A difference of two of its figures counts as its own ("₹12.5 L ahead" when the model printed both totals).
 */
export function unbackedFigures(spec: DeckSpec, output: unknown): Figure[] {
    const known = [...new Set(modelNumbers(output).map((v) => Math.abs(v)))];
    // Differences of the larger figures: what a deck says one side is "ahead by".
    const big = known.filter((v) => v >= 1000).slice(0, 400);
    const gaps = big.flatMap((a, i) => big.slice(i + 1).map((b) => Math.abs(a - b)));
    // And shares of one another: ₹7.5 L of ₹1 Cr is the 7.5% a slide shows.
    const shares = big.flatMap((a) => big.filter((b) => b > a).map((b) => a / b));
    const near = (v: number, p: number, slack: number) => Math.abs(Math.abs(v) - p) <= slack + Math.abs(p) * 1e-9;
    // A worked-out figure must also be close to it: among hundreds of gaps one lies within ±₹0.5 L of "₹21 L" by chance.
    const derived = [...gaps, ...shares];
    const backed = (f: Figure) =>
        f.values.some((v, k) => known.some((p) => near(v, p, f.slack[k]!)) || derived.some((p) => near(v, p, Math.min(f.slack[k]!, Math.abs(p) * 0.015))));
    return deckFigures(spec).filter((f) => !backed(f));
}
