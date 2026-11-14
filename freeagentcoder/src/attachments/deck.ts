import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { imageSize } from 'image-size';
import PptxGenJS from 'pptxgenjs';
import { displayPath, parseLoose, toolError, type Tool } from '@agentic/core';
import { checkPptx, textClashes, type VisualReview } from './docCheck';
import { unbackedFigures } from './figures';
import { ICON_NAMES } from './icons';
import { iconPoints } from './iconShapes';
import { renderToPdf } from './render';

/**
 * make_deck: a presentation from an outline. The model writes what each slide
 * says; tested layouts decide how it looks (the PPTAgent and Presenton idea:
 * content apart from design). Before this, the agent wrote hundreds of lines of
 * python-pptx and matplotlib per deck and repeated the same mistakes (a 0-255
 * tuple passed to matplotlib, bars clipped by their own axis, a blank PDF,
 * invented "impact scores").
 *
 * The look follows decks people make with Gamma: pictures that fill one side
 * of the slide, line icons on cards, small tags above titles, a coloured rule
 * over each card and column, numbered steps with dividers, tables, galleries,
 * a callout for the line to remember, and a closing statement. Built with
 * PptxGenJS (MIT): charts are native and editable, icons are native shapes,
 * the PDF comes from LibreOffice or PowerPoint, and the pages are reviewed as
 * the audience will see them.
 */

export const LAYOUTS = [
    'title',
    'section',
    'bullets',
    'cards',
    'two_columns',
    'steps',
    'timeline',
    'table',
    'matrix',
    'quote_panels',
    'stages',
    'banner',
    'big_number',
    'chart',
    'kpis',
    'comparison',
    'bars',
    'assumptions',
    'gallery',
    'quote',
    'image',
    'takeaways',
    'closing',
    'sources',
] as const;
export type Layout = (typeof LAYOUTS)[number];

/** A figure on a card: "Mutual fund at 12%" / "₹1.76 Cr" / "after 5 years, before tax". */
export interface Kpi {
    label: string;
    value: string;
    note?: string;
}

export interface SlideSpec {
    layout: Layout;
    title?: string;
    /** A short tag above the title ("TOOLKIT · 02"); on title and closing slides, the line under the title. */
    subtitle?: string;
    points?: string[];
    left?: { heading: string; points: string[] };
    right?: { heading: string; points: string[] };
    cards?: { heading: string; text: string; icon?: string; label?: string }[];
    steps?: { label?: string; heading?: string; text: string }[];
    table?: { columns: string[]; rows: string[][] };
    items?: string[];
    gallery?: { heading: string; text: string; image?: string; imageNote?: string; credit?: string }[];
    number?: string;
    label?: string;
    detail?: string;
    /** prefix and suffix put the unit on the axis and labels: "₹" and " Cr" show 1.5 as ₹1.5 Cr. */
    chart?: { type: 'bar' | 'column' | 'line' | 'pie' | 'doughnut'; categories: string[]; series: { name: string; values: number[] }[]; prefix?: string; suffix?: string };
    takeaway?: string;
    source?: string;
    quote?: string;
    by?: string;
    image?: string;
    imageNote?: string;
    imageSide?: 'left' | 'right';
    credit?: string;
    caption?: string;
    /** matrix: a table whose rows each carry a coloured tag ("Context", "Silence") and cells of a heading and a line. */
    matrix?: { columns: string[]; rows: { tag: string; cells: { heading: string; text?: string }[] }[] };
    /** quote_panels: the panels beside the quote, each with a tag, a heading and a line. */
    panels?: { tag?: string; heading: string; text: string }[];
    /** stages: the stages along one line, above and below it in turn. */
    stages?: { tag?: string; heading: string; text: string }[];
    /** Chips saying what the row colours stand for ("Communication risk", "Operating solution"), on a matrix or table. */
    legend?: string[];
    /** kpis: 2-4 figure cards; on chart and bars, 1-3 cards beside it. */
    kpis?: Kpi[];
    /** comparison: the things compared as columns, a row per measure; a total row stands out in each column's colour. */
    comparison?: { columns: string[]; rows: { label: string; values: string[]; total?: boolean }[] };
    /** bars: one bar per item on one scale; display is the figure shown ("₹1.76 Cr"), light a paler bar of the same colour, reference a dashed line. */
    bars?: { items: { label: string; value: number; display?: string; light?: boolean }[]; reference?: { label: string; value: number } };
    /** assumptions: what the numbers rest on, a row per topic; items are the sources, shown beside them. */
    assumptions?: { label: string; text: string }[];
    /** One line to remember, in a highlighted bar at the bottom ("Final thought: …"). */
    callout?: string;
    notes?: string;
}

export interface DeckSpec {
    path: string;
    title: string;
    subtitle?: string;
    theme?: ThemeName;
    /** The things the deck compares ("Person A: House", "Person B: Mutual fund"): each keeps one colour wherever it appears. */
    entities?: string[];
    /** A line on every slide in place of the deck's title, such as "Illustrative, not investment advice. Assumptions on the last slide." */
    footer?: string;
    slides: SlideSpec[];
    /** A JSON file holding the outline (title, theme, entities, footer, slides): for a long deck, written first with write_file. */
    outline_file?: string;
    /** The model's output (JSON): every figure on an analysis deck is looked up in it. */
    figures_file?: string;
    /** Changes to the outline file by slide number: { slide: 12, field: "callout", value: "…" }, "bars.items.1.value", or field "remove". */
    changes?: { slide: number; field: string; value?: unknown }[];
}

/** One change to an outline, by slide number and a dotted field ("kpis.0.value"); undefined when it cannot apply. */
export function applyChange(slides: unknown[], change: { slide: number; field: string; value?: unknown }): string | undefined {
    const index = Math.trunc(Number(change.slide)) - 1;
    if (!Number.isFinite(index) || index < 0 || index >= slides.length) {return `there is no slide ${change.slide} (the deck has ${slides.length})`;}
    if (change.field === 'remove') {
        slides.splice(index, 1);
        return undefined;
    }
    const keys = String(change.field || '').split('.').filter(Boolean);
    if (!keys.length) {return `slide ${change.slide}: say which field to change`;}
    const slide = slides[index] as Record<string, unknown>;
    let at = slide;
    for (const key of keys.slice(0, -1)) {
        const next = at[key];
        if (!next || typeof next !== 'object') {
            const has = Object.keys(slide).filter((k) => k !== 'layout').join(', ');
            return `slide ${change.slide} (${String(slide.layout)}) has no ${keys.slice(0, keys.indexOf(key) + 1).join('.')}; it has ${has}`;
        }
        at = next as Record<string, unknown>;
    }
    const last = keys[keys.length - 1]!;
    if (change.value === undefined || change.value === null) {
        delete at[last];
    } else {
        at[last] = change.value;
    }
    return undefined;
}

/** The figures last reported for each deck: the same list twice is not sent back again, so a right but unusual figure cannot trap a task. */
const reportedFigures = new Map<string, string>();

interface Theme {
    dark: boolean;
    bg: string;
    surface: string;
    text: string;
    muted: string;
    /** The palette for cards, columns and steps, in order. */
    accents: string[];
    line: string;
    head: string;
    body: string;
    tag: string;
    /** A title slide filled with colour (when there is no picture). */
    titleBg?: string;
    /**
     * An analysis deck (a comparison, a forecast, a financial case): one colour per thing compared, everywhere it appears,
     * one steady colour for everything else, quiet tags above the titles, and no picture panels.
     */
    analysis?: boolean;
    /** The colour of everything that is not one of the deck's entities. */
    neutral?: string;
    /** Keynote: one idea a slide, statements and numbers centred and large, a soft glow of the accent behind them. */
    stage?: boolean;
    /** Data journalism: a white page, black rules, one signal colour for what matters and greys for the rest, serif headlines. */
    signal?: boolean;
}

const THEMES = {
    editorial: { dark: true, bg: '1F2023', surface: '2D2E33', text: 'F2EBE3', muted: 'B3AA9F', accents: ['D9733B', 'E9B872', 'C2553C', '8FB3A8'], line: '45464C', head: 'Georgia', body: 'Segoe UI', tag: 'Consolas' },
    workshop: { dark: false, bg: 'FFFFFF', surface: 'F4F6FB', text: '111827', muted: '4B5563', accents: ['1F4FD8', 'F28C28', 'D6246E', '1F8A4C'], line: 'E5E7EB', head: 'Segoe UI Black', body: 'Segoe UI', tag: 'Consolas', titleBg: '1F4FD8' },
    terminal: { dark: true, bg: '0E0E10', surface: '1C1C20', text: 'F5F5F5', muted: 'A1A1AA', accents: ['EC4899', 'A78BFA', '22D3EE', 'F59E0B'], line: '2A2A30', head: 'Consolas', body: 'Segoe UI', tag: 'Consolas' },
    midnight: { dark: true, bg: '0F172A', surface: '1E293B', text: 'F8FAFC', muted: '94A3B8', accents: ['38BDF8', 'F472B6', 'A3E635', 'FBBF24'], line: '334155', head: 'Segoe UI Semibold', body: 'Segoe UI', tag: 'Consolas' },
    ivory: { dark: false, bg: 'FAFAF7', surface: 'FFFFFF', text: '1F2933', muted: '6B7280', accents: ['2563EB', 'F59E0B', 'DB2777', '059669'], line: 'E5E7EB', head: 'Segoe UI Semibold', body: 'Segoe UI', tag: 'Consolas' },
    forest: { dark: false, bg: 'F4F7F2', surface: 'FFFFFF', text: '1E2B22', muted: '5F6F65', accents: ['2F855A', 'C05621', '2B6CB0', 'B7791F'], line: 'D9E3D4', head: 'Georgia', body: 'Segoe UI', tag: 'Consolas' },
    ember: { dark: true, bg: '1C1917', surface: '292524', text: 'FAFAF9', muted: 'A8A29E', accents: ['FB923C', '60A5FA', 'F472B6', 'A3E635'], line: '44403C', head: 'Segoe UI Semibold', body: 'Segoe UI', tag: 'Consolas' },
    ocean: { dark: false, bg: 'F0F7FA', surface: 'FFFFFF', text: '0F2533', muted: '587083', accents: ['0E7490', 'E11D48', '7C3AED', 'D97706'], line: 'D4E4EC', head: 'Segoe UI Semibold', body: 'Segoe UI', tag: 'Consolas', titleBg: '0E7490' },
    // Numbers and comparisons: a warm paper page, a navy title, and the entities in burnt orange, teal, blue and ochre.
    analysis: { dark: false, bg: 'F5F3EF', surface: 'FFFFFF', text: '1E2833', muted: '5B6573', accents: ['C2541A', '1F7A6D', '2F5D8A', 'A3762A'], line: 'E3DED6', head: 'Segoe UI Semibold', body: 'Segoe UI', tag: 'Segoe UI Semibold', titleBg: '16263B', analysis: true, neutral: '2F5D8A' },
    // Data journalism, for a report or an analysis read closely: what matters in one signal red, everything else in greys.
    signal: { dark: false, bg: 'FFFFFF', surface: 'FFFFFF', text: '121212', muted: '585858', accents: ['D6402B', '6E6E6E', '9C9C9C', '3F3F3F'], line: 'DADADA', head: 'Georgia', body: 'Segoe UI', tag: 'Segoe UI Semibold', analysis: true, signal: true, neutral: '7A7A7A' },
    // A keynote, for a talk, a launch or a pitch: an ink page, one statement or one number a slide, centred and large.
    stage: { dark: true, bg: '0C0C11', surface: '17171F', text: 'F4F4F6', muted: 'A3A3AF', accents: ['8B7CFF', 'F2B33D', '35C9B4', 'FF7A6B'], line: '2A2A34', head: 'Segoe UI Semibold', body: 'Segoe UI', tag: 'Segoe UI Semibold', stage: true },
} satisfies Record<string, Theme>;
export type ThemeName = keyof typeof THEMES;
const THEME_NAMES = Object.keys(THEMES) as ThemeName[];

const W = 13.333;
const H = 7.5;
const M = 0.65;
const BOTTOM = 6.85;
/** The share of the slide a side picture fills, edge to edge. */
const PANEL = 0.42;
/** Layouts that put a picture beside their content, full height. */
const PANEL_LAYOUTS = new Set<Layout>(['bullets', 'steps', 'timeline', 'big_number', 'quote', 'closing', 'cards', 'takeaways']);

// ---------------------------------------------------------------- repairs

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : undefined);
const firstStr = (o: Loose, ...keys: string[]) => keys.map((k) => str(o[k])).find((v) => v !== undefined && v !== '');

const LAYOUT_NAMES: Record<string, Layout> = {
    compare: 'comparison',
    versus: 'comparison',
    kpi: 'kpis',
    metrics: 'kpis',
    key_figures: 'kpis',
    figures: 'kpis',
    bar_chart: 'bars',
    bar_compare: 'bars',
    method: 'assumptions',
    methodology: 'assumptions',
    assumptions_sources: 'assumptions',
    columns: 'two_columns',
    pros_cons: 'two_columns',
    stat: 'big_number',
    stats: 'big_number',
    number: 'big_number',
    metric: 'big_number',
    list: 'bullets',
    intro: 'bullets',
    content: 'bullets',
    text: 'bullets',
    process: 'steps',
    numbered: 'steps',
    history: 'timeline',
    images: 'gallery',
    examples: 'gallery',
    photo: 'image',
    picture: 'image',
    conclusion: 'takeaways',
    summary: 'takeaways',
    key_takeaways: 'takeaways',
    thanks: 'closing',
    thank_you: 'closing',
    end: 'closing',
    references: 'sources',
    citations: 'sources',
    cover: 'title',
    title_slide: 'title',
    tagged_table: 'matrix',
    tag_table: 'matrix',
    case_study: 'quote_panels',
    scenario: 'quote_panels',
    framework: 'stages',
    loop: 'stages',
    phases: 'stages',
    image_top: 'banner',
    banner_grid: 'banner',
};

/** A list of strings, whatever shape the model wrote it in. */
function asStrings(v: unknown): string[] | undefined {
    if (!Array.isArray(v)) {return typeof v === 'string' && v.trim() ? [v] : undefined;}
    return v
        .map((x) => (isObj(x) ? [firstStr(x, 'heading', 'title', 'label', 'name'), firstStr(x, 'text', 'description', 'detail', 'body', 'url')].filter(Boolean).join(': ') : str(x)))
        .filter((x): x is string => !!x);
}

/** Splits a list into `parts` runs of near-equal length, in order. */
function evenly<T>(list: T[], max: number): T[][] {
    const parts = Math.ceil(list.length / max);
    const size = Math.ceil(list.length / parts);
    return Array.from({ length: parts }, (_, i) => list.slice(i * size, (i + 1) * size)).filter((part) => part.length);
}

/** The figure in a value written as a sentence: "MF still ahead by ~Rs 10 L" is ~Rs 10 L, "20% w/ indexation" is 20%. */
const FIGURE = /[~≈+\-−]?\s*(?:(?:Rs\.?|INR|₹|\$|€|£)\s*)?\d[\d,]*(?:\.\d+)?\s*(?:%|Cr\b|crores?\b|L\b|lakhs?\b|K\b|M\b|bn\b|x\b|×)?(?:\s*\/\s*(?:yr|year|month|mo)\b)?/i;

/** A figure card holds a figure; the words around it go to its note, so a sentence written as a value is not refused. */
function tidyKpi(k: Kpi): Kpi {
    if (!k.value || k.value.length <= 14) {return k;}
    const figure = FIGURE.exec(k.value)?.[0]?.trim();
    if (!figure || figure.length > 14) {return k;}
    const rest = k.value.replace(FIGURE, '').replace(/\s{2,}/g, ' ').trim();
    const note = [k.value.startsWith(figure) ? rest : k.value, k.note].filter(Boolean).join('. ');
    return { ...k, value: figure, note: note || undefined };
}

/**
 * A slide with more than fits is split, not refused: eight figure cards become two slides of four, fifteen assumptions
 * two slides, a long comparison two tables. Refusing them sent a real analysis deck round in circles for 2M tokens.
 * Beside a chart or bars, figure cards past three go to the speaker notes.
 */
function splitCrowded(s: Loose): Loose[] {
    const more = (part: number, parts: number, extra: Loose): Loose => ({ ...s, ...extra, subtitle: parts > 1 && part > 0 ? `${String(s.subtitle ?? '').trim()}${s.subtitle ? ' · ' : ''}CONTINUED` : s.subtitle, callout: part === parts - 1 ? s.callout : undefined });
    if (Array.isArray(s.kpis)) {
        s = { ...s, kpis: (s.kpis as Kpi[]).map(tidyKpi) };
    }
    const kpis = s.kpis as Kpi[] | undefined;
    if ((s.layout === 'chart' || s.layout === 'bars') && kpis && kpis.length > 3) {
        const extra = kpis.slice(3).map((k) => `${k.label}: ${k.value}${k.note ? ` (${k.note})` : ''}`).join('\n');
        return [{ ...s, kpis: kpis.slice(0, 3), notes: [s.notes, extra].filter(Boolean).join('\n') }];
    }
    if (s.layout === 'kpis' && kpis && kpis.length > 4) {
        const parts = evenly(kpis, 4);
        return parts.map((part, i) => more(i, parts.length, { kpis: part }));
    }
    if (s.layout === 'assumptions' && Array.isArray(s.assumptions) && s.assumptions.length > 8) {
        const parts = evenly(s.assumptions as unknown[], 7);
        return parts.map((part, i) => more(i, parts.length, { assumptions: part, items: i === parts.length - 1 ? s.items : undefined }));
    }
    const left = s.left as { heading?: unknown; points?: unknown[] } | undefined;
    const right = s.right as { heading?: unknown; points?: unknown[] } | undefined;
    if (s.layout === 'two_columns' && left && right && Array.isArray(left.points) && Array.isArray(right.points) && Math.max(left.points.length, right.points.length) > 6) {
        const halves = Math.ceil(Math.max(left.points.length, right.points.length) / 6);
        const cut = (list: unknown[], i: number) => evenly(list, Math.ceil(list.length / halves))[i] ?? [];
        return Array.from({ length: halves }, (_, i) => more(i, halves, { left: { ...left, points: cut(left.points!, i) }, right: { ...right, points: cut(right.points!, i) } }));
    }
    const cmp = s.comparison as { columns?: unknown; rows?: unknown[] } | undefined;
    if (s.layout === 'comparison' && cmp && Array.isArray(cmp.rows) && cmp.rows.length > 8) {
        const parts = evenly(cmp.rows, 7);
        return parts.map((part, i) => more(i, parts.length, { comparison: { ...cmp, rows: part } }));
    }
    return [s];
}

/**
 * The outline with the slips models make put right, so a deck is not refused
 * (and the agent does not fall back to writing a script) over a field name:
 * gallery items written as `items`, cards or steps as `points`, a timeline as
 * "1956: text" strings, columns as plain lists, a chart as {label, value}
 * pairs, table rows as objects, layouts called "comparison" or "conclusion".
 */
export function repairDeck(raw: Loose): Loose {
    const args: Loose = { ...raw };
    if (typeof args.slides === 'string') {
        const read = parseLoose(args.slides);
        if (read.value !== undefined) {args.slides = read.value;}
    }
    if (!Array.isArray(args.slides)) {return args;}
    args.slides = args.slides.map((input) => {
        if (!isObj(input)) {return input;}
        const s: Loose = { ...input };
        let layout = String(s.layout ?? s.type ?? '').toLowerCase().trim().replace(/[\s-]+/g, '_');
        layout = (LAYOUT_NAMES[layout] ?? layout) as string;
        // Cards of figures written under "stats", a comparison written as two lists, bars written as a chart.
        if (['big_number', 'cards'].includes(layout) && Array.isArray(s.kpis) && s.kpis.length > 1) {layout = 'kpis';}
        if (layout === 'comparison' && !isObj(s.comparison) && !isObj(s.table) && (s.left || s.right || Array.isArray(s.columns))) {layout = 'two_columns';}
        if (layout === 'chart' && (isObj(s.bars) || Array.isArray(s.bars)) && !isObj(s.chart)) {layout = 'bars';}
        s.layout = layout;
        delete s.type;
        if (!s.title && str(s.heading)) {s.title = s.heading;}
        if (!s.image) {s.image = firstStr(s, 'imagePath', 'image_path', 'img', 'picture');}
        if (!s.imageNote) {s.imageNote = firstStr(s, 'image_note', 'imageDescription', 'image_description');}
        if (!s.by) {s.by = firstStr(s, 'author', 'attribution', 'speaker');}
        const list = Array.isArray(s.items) ? s.items : Array.isArray(s.points) ? s.points : undefined;
        const objects = list?.filter(isObj) ?? [];
        switch (layout) {
            case 'gallery':
                if (!Array.isArray(s.gallery) && objects.length) {
                    s.gallery = objects.map((o) => ({ heading: firstStr(o, 'heading', 'title', 'name', 'label') ?? '', text: firstStr(o, 'text', 'description', 'caption', 'detail') ?? '', image: firstStr(o, 'image', 'imagePath', 'img'), imageNote: firstStr(o, 'imageNote', 'image_note'), credit: firstStr(o, 'credit') }));
                    delete s.items;
                }
                break;
            case 'cards':
                if (!Array.isArray(s.cards) && objects.length) {
                    s.cards = objects.map((o) => ({ heading: firstStr(o, 'heading', 'title', 'name', 'label') ?? '', text: firstStr(o, 'text', 'description', 'detail', 'body') ?? '', icon: firstStr(o, 'icon'), label: firstStr(o, 'tag') }));
                    delete s.items;
                    delete s.points;
                } else if (!Array.isArray(s.cards) && list?.length) {
                    s.cards = asStrings(list)!.map((t) => {
                        const [h, ...rest] = t.split(/:\s+/);
                        return rest.length ? { heading: h!, text: rest.join(': ') } : { heading: t, text: t };
                    });
                    delete s.points;
                }
                break;
            case 'steps':
            case 'timeline': {
                const raw2 = Array.isArray(s.steps) ? s.steps : list;
                if (Array.isArray(raw2)) {
                    s.steps = raw2.map((x) => {
                        if (isObj(x)) {return { label: firstStr(x, 'label', 'year', 'date', 'step'), heading: firstStr(x, 'heading', 'title', 'name'), text: firstStr(x, 'text', 'description', 'detail', 'event') ?? '' };}
                        const t = str(x) ?? '';
                        const m = /^\s*([^:–-]{1,24}?)\s*[:–-]\s+(.+)$/.exec(t);
                        return layout === 'timeline' ? (m ? { label: m[1], text: m[2] } : { label: '', text: t }) : m ? { heading: m[1], text: m[2] } : { heading: t, text: t };
                    });
                    if (!Array.isArray(input.steps)) {
                        delete s.items;
                        delete s.points;
                    }
                }
                break;
            }
            case 'two_columns': {
                const fix = (side: unknown, fallback: string) => (Array.isArray(side) ? { heading: fallback, points: asStrings(side) ?? [] } : isObj(side) ? { heading: firstStr(side, 'heading', 'title') ?? fallback, points: asStrings(side.points ?? side.items) ?? [] } : side);
                const cols = Array.isArray(s.columns) ? s.columns : undefined;
                s.left = fix(s.left ?? cols?.[0], 'Advantages');
                s.right = fix(s.right ?? cols?.[1], 'Disadvantages');
                delete s.columns;
                break;
            }
            case 'big_number':
                if (typeof s.number === 'number') {s.number = String(s.number);}
                if (!s.label) {s.label = firstStr(s, 'caption', 'subtitle') ?? (str(s.detail) ? str(s.detail)!.split(/(?<=\.)\s/)[0] : undefined);}
                break;
            case 'chart': {
                const c = isObj(s.chart) ? { ...s.chart } : undefined;
                if (c) {
                    if (Array.isArray(c.data) && c.data.every(isObj)) {
                        const data = c.data as Loose[];
                        c.categories = data.map((d) => firstStr(d, 'label', 'category', 'name', 'x') ?? '');
                        c.series = [{ name: str(c.name) ?? str(s.title) ?? 'Value', values: data.map((d) => Number(d.value ?? d.y ?? 0)) }];
                        delete c.data;
                    }
                    if (Array.isArray(c.series) && c.series.every((v) => typeof v === 'number')) {
                        c.series = [{ name: str(s.title) ?? 'Value', values: c.series }];
                    }
                    if (Array.isArray(c.labels) && !c.categories) {c.categories = c.labels;}
                    if (!c.type) {c.type = 'column';}
                    s.chart = c;
                }
                break;
            }
            case 'matrix': {
                const mx = isObj(s.matrix) ? { ...s.matrix } : isObj(s.table) ? { ...s.table } : undefined;
                if (mx && Array.isArray(mx.rows)) {
                    mx.rows = (mx.rows as unknown[]).map((row) => {
                        if (!Array.isArray(row)) {return row;}
                        const [tag, ...cells] = row.map((x) => str(x) ?? '');
                        return {
                            tag,
                            cells: cells.map((cell) => {
                                const [h, ...rest] = cell.split(/:\s+/);
                                return rest.length ? { heading: h!, text: rest.join(': ') } : { heading: cell };
                            }),
                        };
                    });
                    s.matrix = mx;
                    delete s.table;
                }
                break;
            }
            case 'quote_panels':
                if (!Array.isArray(s.panels)) {
                    const from = Array.isArray(s.cards) ? (s.cards as unknown[]) : objects;
                    if (from.length) {s.panels = from.filter(isObj).map((o) => ({ tag: firstStr(o, 'tag', 'label'), heading: firstStr(o, 'heading', 'title') ?? '', text: firstStr(o, 'text', 'description', 'detail') ?? '' }));}
                    delete s.cards;
                }
                break;
            case 'stages':
                if (!Array.isArray(s.stages)) {
                    const from = Array.isArray(s.steps) ? (s.steps as unknown[]) : objects;
                    if (from.length) {s.stages = from.filter(isObj).map((o) => ({ tag: firstStr(o, 'tag', 'label'), heading: firstStr(o, 'heading', 'title', 'name') ?? '', text: firstStr(o, 'text', 'description', 'detail') ?? '' }));}
                    delete s.steps;
                }
                break;
            case 'kpis': {
                const from = Array.isArray(s.kpis) ? (s.kpis as unknown[]) : Array.isArray(s.cards) ? (s.cards as unknown[]) : objects;
                s.kpis = from.filter(isObj).map((o) => ({ label: firstStr(o, 'label', 'heading', 'title', 'name') ?? '', value: firstStr(o, 'value', 'number', 'figure', 'stat') ?? '', note: firstStr(o, 'note', 'text', 'detail', 'description') }));
                delete s.cards;
                break;
            }
            case 'comparison': {
                const cmp = isObj(s.comparison) ? { ...s.comparison } : isObj(s.table) ? { ...s.table } : undefined;
                if (cmp && Array.isArray(cmp.rows)) {
                    let columns = Array.isArray(cmp.columns) ? (cmp.columns as unknown[]).map((x) => str(x) ?? '') : [];
                    const arrays = (cmp.rows as unknown[]).every(Array.isArray);
                    // A table's first column is the row labels: { columns: ["", "House", "Fund"], rows: [["Value", "₹1.2 Cr", "₹1.7 Cr"]] }.
                    if (arrays && columns.length === ((cmp.rows as unknown[][])[0]?.length ?? 0)) {columns = columns.slice(1);}
                    cmp.columns = columns;
                    cmp.rows = (cmp.rows as unknown[]).map((row) => {
                        if (Array.isArray(row)) {
                            const [label, ...values] = row.map((x) => str(x) ?? '');
                            return { label, values, total: /^(total|net|final|overall)\b/i.test(label ?? '') || undefined };
                        }
                        if (isObj(row)) {
                            const values = Array.isArray(row.values) ? (row.values as unknown[]).map((x) => str(x) ?? '') : columns.map((col) => str(row[col]) ?? '');
                            return { label: firstStr(row, 'label', 'heading', 'name', 'metric') ?? '', values, total: row.total === true || undefined };
                        }
                        return row;
                    });
                    s.comparison = cmp;
                    delete s.table;
                }
                break;
            }
            case 'bars': {
                const b: Loose | undefined = isObj(s.bars) ? { ...s.bars } : Array.isArray(s.bars) ? { items: s.bars } : undefined;
                if (b && Array.isArray(b.items)) {
                    b.items = (b.items as unknown[]).filter(isObj).map((o) => ({
                        label: firstStr(o, 'label', 'name', 'heading') ?? '',
                        value: Number(o.value ?? o.amount ?? 0),
                        display: firstStr(o, 'display', 'text', 'shown'),
                        light: o.light === true || undefined,
                    }));
                    if (isObj(b.reference)) {b.reference = { label: firstStr(b.reference, 'label', 'name') ?? '', value: Number(b.reference.value ?? 0) };}
                    s.bars = b;
                }
                break;
            }
            case 'assumptions': {
                const from = Array.isArray(s.assumptions) ? (s.assumptions as unknown[]) : Array.isArray(s.points) ? (s.points as unknown[]) : [];
                s.assumptions = from.map((o) => {
                    if (isObj(o)) {return { label: firstStr(o, 'label', 'heading', 'title', 'topic') ?? '', text: firstStr(o, 'text', 'detail', 'value', 'description') ?? '' };}
                    const [h, ...rest] = (str(o) ?? '').split(/:\s+/);
                    return { label: rest.length ? h : '', text: rest.length ? rest.join(': ') : h };
                });
                if (!Array.isArray(input.assumptions)) {delete s.points;}
                if (!Array.isArray(s.items) && Array.isArray(s.sources)) {s.items = asStrings(s.sources);}
                delete s.sources;
                break;
            }
            case 'table': {
                const t = isObj(s.table) ? { ...s.table } : undefined;
                if (t && Array.isArray(t.rows) && t.rows.every(isObj)) {
                    const rows = t.rows as Loose[];
                    const columns = Array.isArray(t.columns) ? (t.columns as string[]) : Object.keys(rows[0] ?? {});
                    t.columns = columns;
                    t.rows = rows.map((r) => columns.map((col) => str(r[col]) ?? ''));
                    s.table = t;
                }
                break;
            }
            default:
                break;
        }
        // Lists of plain text where the model wrote objects.
        for (const key of ['points', 'items']) {
            if (Array.isArray(s[key]) && (s[key] as unknown[]).some(isObj)) {s[key] = asStrings(s[key]);}
        }
        return s;
    });
    args.slides = (args.slides as unknown[]).flatMap((s) => (isObj(s) ? splitCrowded(s) : [s]));
    // An analysis deck's figures come from its model, and its sources are listed at the end: a chart there is not refused for a missing line.
    const slides = args.slides as unknown[];
    if (args.theme === 'analysis' && slides.some((s) => isObj(s) && ['assumptions', 'sources'].includes(String(s.layout)) && Array.isArray(s.items) && s.items.length)) {
        args.slides = slides.map((s) => (isObj(s) && ['chart', 'bars'].includes(String(s.layout)) && !str(s.source) ? { ...s, source: 'Worked out in the model; assumptions and sources at the end' } : s));
    }
    // "presentations/house.pdf": the deck is the .pptx, and its PDF copy is made beside it.
    if (typeof args.path === 'string') {args.path = args.path.replace(/\.pdf$/i, '');}
    return args;
}

/** How each layout is written, shown when a slide cannot be built. */
const SHAPES: Partial<Record<Layout, string>> = {
    cards: '{ layout: "cards", title, cards: [{ heading, text, icon }] }',
    gallery: '{ layout: "gallery", title, gallery: [{ heading, text, image }] }',
    steps: '{ layout: "steps", title, steps: [{ heading, text }] }',
    timeline: '{ layout: "timeline", title, steps: [{ label: "1997", text }] }',
    two_columns: '{ layout: "two_columns", title, left: { heading, points: [...] }, right: { heading, points: [...] } }',
    table: '{ layout: "table", title, table: { columns: [...], rows: [[...], [...]] } }',
    big_number: '{ layout: "big_number", title, number: "40%", label, detail, source }',
    chart: '{ layout: "chart", title, chart: { type: "column", categories: [...], series: [{ name, values: [...] }] }, takeaway, source }',
    quote: '{ layout: "quote", quote, by }',
    matrix: '{ layout: "matrix", title, legend: ["Risk", "Fix"], matrix: { columns: ["Area", "What goes wrong", "What to do"], rows: [{ tag: "Context", cells: [{ heading, text }, { heading, text }] }] } }',
    quote_panels: '{ layout: "quote_panels", title, label: "Slack · 4:45 PM", quote, by: "the context", panels: [{ tag: "Prompt 01", heading, text }] }',
    stages: '{ layout: "stages", title, stages: [{ tag: "Stage 1", heading, text }], callout: "Principle: …" }',
    banner: '{ layout: "banner", title, image, cards: [{ heading, text }] }',
    kpis: '{ layout: "kpis", title, kpis: [{ label: "Mutual fund at 12%", value: "₹1.76 Cr", note: "after 5 years" }] }',
    comparison: '{ layout: "comparison", title, comparison: { columns: ["House", "Mutual fund"], rows: [{ label: "Value after 5 years", values: ["₹1.28 Cr", "₹1.76 Cr"] }, { label: "Net gain", values: ["₹12 L", "₹62 L"], total: true }] } }',
    bars: '{ layout: "bars", title, bars: { items: [{ label: "House", value: 1.28, display: "₹1.28 Cr" }], reference: { label: "Money put in", value: 1.0 } }, kpis: [...], source }',
    assumptions: '{ layout: "assumptions", title, assumptions: [{ label: "Fund return", text: "12% a year, before tax" }], items: ["IGRS Andhra Pradesh, stamp duty and registration, 2026"] }',
};

// ---------------------------------------------------------------- validation

const LIMITS = { kpis: [2, 4], sideKpis: [1, 3], compareColumns: [2, 5], compareRows: [2, 8], bars: [2, 8], assumptions: [2, 8], points: 6, pointChars: 170, titleChars: 90, cards: [2, 4], steps: [2, 6], timeline: [3, 6], gallery: [2, 4], columns: [2, 5], rows: 7, categories: 12, callout: 180, matrixColumns: [2, 4], matrixRows: [2, 5], panels: [2, 4], stages: [3, 5] } as const;
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const hasPicture = (s: SlideSpec) => !!(s.image || s.imageNote);

/** What must change before the deck can be built (`errors`), and what is worth improving (`advice`). */
export function deckProblems(spec: DeckSpec): { errors: string[]; advice: string[] } {
    const errors: string[] = [];
    const advice: string[] = [];
    if (!spec.slides?.length) {errors.push('Give at least one slide.');}
    if (spec.theme && !THEME_NAMES.includes(spec.theme)) {errors.push(`theme must be one of ${THEME_NAMES.join(', ')}.`);}
    const slides = spec.slides ?? [];
    slides.forEach((s, i) => {
        const at = `Slide ${i + 1} (${s.layout})`;
        if (!LAYOUTS.includes(s.layout)) {
            errors.push(`Slide ${i + 1}: layout "${String(s.layout)}" is not one of ${LAYOUTS.join(', ')}.`);
            return;
        }
        // An analysis deck's titles are its findings, a sentence each ("At 12%, the fund ends ₹48 lakh ahead"): a little longer is allowed.
        const titleMax = spec.theme === 'analysis' ? 110 : LIMITS.titleChars;
        // Lengths are advice, not refusals: every box is measured and its text sized to fit, and refusing a deck over a
        // callout ten characters long once ended a whole task with no deck at all.
        if (s.title && s.title.length > titleMax) {advice.push(`${at}: the title has ${s.title.length} characters; under ${titleMax} reads better (one line that says the point).`);}
        if (s.callout && s.callout.length > LIMITS.callout) {advice.push(`${at}: the callout has ${s.callout.length} characters; under ${LIMITS.callout} reads better.`);}
        const needs = (field: keyof SlideSpec, what: string) => {
            const v = s[field];
            if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) {errors.push(`${at}: needs ${what}.`);}
        };
        const pointList = (list: string[] | undefined, where: string) => {
            if (!list) {return;}
            if (list.length > LIMITS.points) {errors.push(`${at}: ${where} has ${list.length} points; at most ${LIMITS.points}. Split it into two slides or put detail in notes.`);}
            list.forEach((p, k) => {
                if (p.length > LIMITS.pointChars) {advice.push(`${at}: point ${k + 1} has ${p.length} characters; under ${LIMITS.pointChars} reads better (detail can go in notes).`);}
            });
        };
        const count = (list: unknown[] | undefined, [lo, hi]: readonly [number, number], what: string) => {
            if (!list || list.length < lo || list.length > hi) {errors.push(`${at}: needs ${lo} to ${hi} ${what}.`);}
        };
        if (!['title', 'quote', 'sources', 'closing'].includes(s.layout)) {needs('title', 'a title');}
        switch (s.layout) {
            case 'bullets':
            case 'takeaways':
                needs('points', 'points');
                pointList(s.points, 'it');
                break;
            case 'two_columns':
                if (!s.left?.points?.length || !s.right?.points?.length || !s.left.heading || !s.right.heading) {errors.push(`${at}: needs left and right, each with a heading and points.`);}
                pointList(s.left?.points, 'the left column');
                pointList(s.right?.points, 'the right column');
                break;
            case 'cards':
                count(s.cards, LIMITS.cards, 'cards');
                s.cards?.forEach((c, k) => {
                    if (!c.heading || !c.text) {errors.push(`${at}: card ${k + 1} needs a heading and text.`);}
                    if (c.text && words(c.text) > 32) {advice.push(`${at}: card ${k + 1} has ${words(c.text)} words; under 32 reads better.`);}
                    if (c.icon && !ICON_NAMES.includes(c.icon)) {advice.push(`${at}: there is no icon "${c.icon}" (a number is shown instead). Icons: ${ICON_NAMES.join(', ')}.`);}
                });
                if (spec.theme !== 'analysis' && s.cards?.length && !s.cards.some((c) => c.icon)) {advice.push(`${at}: give each card an icon; Gamma-style cards read faster with one.`);}
                break;
            case 'steps':
                count(s.steps, LIMITS.steps, 'steps');
                s.steps?.forEach((st, k) => {
                    if (!st.heading || !st.text) {errors.push(`${at}: step ${k + 1} needs a heading and text.`);}
                });
                break;
            case 'timeline':
                count(s.steps, LIMITS.timeline, 'steps');
                s.steps?.forEach((st, k) => {
                    if (!st.label || !st.text) {errors.push(`${at}: step ${k + 1} needs a label (a year or phase) and text.`);}
                });
                break;
            case 'table': {
                const t = s.table;
                if (!t?.columns?.length || t.columns.length < LIMITS.columns[0] || t.columns.length > LIMITS.columns[1]) {errors.push(`${at}: needs table.columns, ${LIMITS.columns[0]} to ${LIMITS.columns[1]} of them.`);}
                if (!t?.rows?.length || t.rows.length > LIMITS.rows) {errors.push(`${at}: needs table.rows, 1 to ${LIMITS.rows} of them.`);}
                t?.rows?.forEach((r, k) => {
                    if (t.columns && r.length !== t.columns.length) {errors.push(`${at}: row ${k + 1} has ${r.length} cells for ${t.columns.length} columns.`);}
                });
                break;
            }
            case 'matrix': {
                const mx = s.matrix;
                if (!mx?.columns?.length || mx.columns.length < LIMITS.matrixColumns[0] || mx.columns.length > LIMITS.matrixColumns[1]) {errors.push(`${at}: needs matrix.columns, ${LIMITS.matrixColumns[0]} to ${LIMITS.matrixColumns[1]} of them, the tags first.`);}
                count(mx?.rows, LIMITS.matrixRows, 'matrix rows');
                mx?.rows?.forEach((row, k) => {
                    if (!row.tag) {errors.push(`${at}: row ${k + 1} needs a tag.`);}
                    if (mx.columns && row.cells?.length !== mx.columns.length - 1) {errors.push(`${at}: row ${k + 1} needs ${mx.columns.length - 1} cells, one for each column after the tags.`);}
                    row.cells?.forEach((cell, j) => {
                        if (!cell.heading) {errors.push(`${at}: row ${k + 1}, cell ${j + 1} needs a heading.`);}
                        if (cell.text && words(cell.text) > 22) {advice.push(`${at}: row ${k + 1}, cell ${j + 1} has ${words(cell.text)} words; under 22 reads better.`);}
                    });
                });
                break;
            }
            case 'quote_panels':
                needs('quote', 'the quote');
                count(s.panels, LIMITS.panels, 'panels');
                s.panels?.forEach((p, k) => {
                    if (!p.heading || !p.text) {errors.push(`${at}: panel ${k + 1} needs a heading and text.`);}
                });
                break;
            case 'stages':
                count(s.stages, LIMITS.stages, 'stages');
                s.stages?.forEach((st, k) => {
                    if (!st.heading || !st.text) {errors.push(`${at}: stage ${k + 1} needs a heading and text.`);}
                    if (st.text && words(st.text) > 28) {advice.push(`${at}: stage ${k + 1} has ${words(st.text)} words; under 28 reads better.`);}
                });
                break;
            case 'banner':
                if (!hasPicture(s)) {errors.push(`${at}: needs image (a file) or imageNote for the band across the top.`);}
                count(s.cards, [2, 4], 'cards (heading and text) under the band');
                break;
            case 'gallery':
                count(s.gallery, LIMITS.gallery, 'gallery items');
                s.gallery?.forEach((g, k) => {
                    if (!g.heading || !g.text) {errors.push(`${at}: item ${k + 1} needs a heading and text.`);}
                });
                break;
            case 'big_number':
                needs('number', 'the number');
                needs('label', 'a label saying what the number is');
                needs('source', 'source: where the figure comes from (a figure without one is not shown)');
                break;
            case 'chart': {
                const c = s.chart;
                needs('source', 'source: where the figures come from. If they are not real, sourced figures, use cards or two_columns instead of a chart');
                if (!c || !c.categories?.length || !c.series?.length) {
                    errors.push(`${at}: needs chart with categories and series.`);
                    break;
                }
                if (c.categories.length > LIMITS.categories) {errors.push(`${at}: ${c.categories.length} categories; at most ${LIMITS.categories}.`);}
                if ((c.type === 'pie' || c.type === 'doughnut') && c.series.length > 1) {errors.push(`${at}: a ${c.type} chart takes one series.`);}
                c.series.forEach((ser) => {
                    if (ser.values?.length !== c.categories.length || ser.values.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
                        errors.push(`${at}: series "${ser.name}" needs one number for each of the ${c.categories.length} categories.`);
                    }
                });
                if (!s.takeaway && !s.kpis?.length) {advice.push(`${at}: add takeaway, the one sentence the chart proves, or kpis beside it.`);}
                if (s.kpis && (s.kpis.length < LIMITS.sideKpis[0] || s.kpis.length > LIMITS.sideKpis[1])) {errors.push(`${at}: beside a chart, 1 to 3 kpis.`);}
                break;
            }
            case 'kpis':
                count(s.kpis, LIMITS.kpis, 'kpis (label, value, note)');
                s.kpis?.forEach((k, j) => {
                    if (!k.label || !k.value) {errors.push(`${at}: kpi ${j + 1} needs a label and a value.`);}
                    if (k.value && k.value.length > 14) {errors.push(`${at}: kpi ${j + 1}'s value "${k.value}" is long; a value is a figure ("₹1.76 Cr", "12.2%"), its meaning goes in note.`);}
                });
                break;
            case 'comparison': {
                const cmp = s.comparison;
                count(cmp?.columns, LIMITS.compareColumns, 'comparison.columns (the things compared)');
                count(cmp?.rows, LIMITS.compareRows, 'comparison.rows (label, values)');
                cmp?.rows?.forEach((row, j) => {
                    if (!row.label) {errors.push(`${at}: row ${j + 1} needs a label.`);}
                    if (cmp.columns && row.values?.length !== cmp.columns.length) {advice.push(`${at}: row ${j + 1} had ${row.values?.length ?? 0} values for ${cmp.columns.length} columns; it was evened out with "—" (check it reads right).`);}
                });
                break;
            }
            case 'bars': {
                const b = s.bars;
                count(b?.items, LIMITS.bars, 'bars.items (label, value, display)');
                b?.items?.forEach((it, j) => {
                    if (!it.label || !Number.isFinite(it.value)) {errors.push(`${at}: bar ${j + 1} needs a label and a number for its value.`);}
                });
                if (b?.reference && !Number.isFinite(b.reference.value)) {errors.push(`${at}: the reference needs a number.`);}
                needs('source', 'source: where the figures come from (the model or data that computed them)');
                if (s.kpis && (s.kpis.length < LIMITS.sideKpis[0] || s.kpis.length > LIMITS.sideKpis[1])) {errors.push(`${at}: beside bars, 1 to 3 kpis.`);}
                break;
            }
            case 'assumptions':
                count(s.assumptions, LIMITS.assumptions, 'assumptions (label, text)');
                s.assumptions?.forEach((a, j) => {
                    if (!a.label || !a.text) {errors.push(`${at}: assumption ${j + 1} needs a label and text.`);}
                });
                if (!slides.some((x) => (x.layout === 'assumptions' || x.layout === 'sources') && x.items?.length)) {advice.push(`${at}: list the sources in items, beside the assumptions.`);}
                break;
            case 'quote':
                needs('quote', 'the quote');
                needs('by', 'by: who said it and when');
                advice.push(`${at}: keep a quote only if you are sure of its exact words and who said them; otherwise use big_number or cards.`);
                break;
            case 'image':
                if (!hasPicture(s)) {errors.push(`${at}: needs image (a file) or imageNote (what the picture should show).`);}
                break;
            case 'closing':
                if (!s.title) {errors.push(`${at}: needs title, the closing statement.`);}
                break;
            case 'sources':
                needs('items', 'items');
                if (s.items?.some((it) => it.length < 25 || !/\b(?:19|20)\d{2}\b/.test(it))) {
                    advice.push(`${at}: write each source as a full citation (who, what, year), e.g. "World Economic Forum, The Future of Jobs Report 2025"; "Wikimedia images" or "X data" is not a source. List only what the slides cite.`);
                }
                break;
            default:
                break;
        }
    });
    const broken = new Set(errors.map((e) => /^Slide (\d+)/.exec(e)?.[1]).filter(Boolean));
    for (const n of broken) {
        const shape = SHAPES[slides[Number(n) - 1]?.layout as Layout];
        if (shape) {errors.push(`Slide ${n} is written like this: ${shape}`);}
    }
    for (let i = 2; i < slides.length; i++) {
        const continued = (n: number) => /CONTINUED$/.test(slides[n]?.subtitle ?? '');
        if (slides[i]!.layout === slides[i - 1]!.layout && slides[i]!.layout === slides[i - 2]!.layout && !continued(i) && !continued(i - 1)) {
            advice.push(`Slides ${i - 1} to ${i + 1} all use ${slides[i]!.layout}: vary the layouts (cards, steps, matrix, stages, quote_panels, banner, table, big_number, gallery, timeline) so the deck does not read as one list.`);
        }
    }
    if (slides.length < 12 && slides.some((s) => s.layout === 'section')) {
        advice.push('A section slide is mostly empty; in a deck under 12 slides drop it and let the next title carry the point.');
    }
    if (spec.theme === 'analysis') {
        if (slides.some((s) => hasPicture(s) && s.layout !== 'image')) {advice.push('An analysis deck needs no decorative photos: its charts and figures are the pictures. Drop image and imageNote unless the picture is evidence.');}
        if (!slides.some((s) => ['chart', 'bars'].includes(s.layout))) {advice.push('An analysis deck should show its numbers: add a chart (how values grow) or bars (how outcomes compare).');}
        if (!slides.some((s) => s.layout === 'assumptions' || s.layout === 'sources')) {advice.push('Add an assumptions slide (what the numbers rest on, with sources) near the end.');}
    } else if (slides.length > 3 && !slides.some((s) => hasPicture(s) || s.layout === 'gallery' || s.layout === 'chart')) {
        advice.push('No slide has a picture: give the title slide and one or two others a real photo from find_image (it fills one side of the slide).');
    }
    return { errors, advice };
}

// ---------------------------------------------------------------- layout helpers

/**
 * Text that could not fit its box even at the smallest size allowed, noted while a slide is measured (see measure):
 * drawn anyway, it ran on into what was below it, as six reasons beside a picture did, each through the next one's rule.
 */
let tooLong: string[] | undefined;

/** The largest size from `max` down to `min` at which the text fits its box (about half an em per character). */
export function fitFont(lines: string[], boxW: number, boxH: number, max: number, min: number, gap = 0.12, em = 0.52): number {
    for (let pt = max; pt >= min; pt -= 1) {
        const perLine = Math.max(6, Math.floor((boxW * 72) / (pt * em)));
        const rows = lines.reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0);
        if ((rows * pt * 1.22) / 72 + lines.length * gap <= boxH) {return pt;}
    }
    tooLong?.push(lines.join(' ').replace(/\s+/g, ' ').slice(0, 50));
    return min;
}

/** About how tall text runs at `pt` in a box `w` inches wide. */
function textHeight(lines: string[], w: number, pt: number, gap = 0, em = 0.52): number {
    const perLine = Math.max(6, Math.floor((w * 72) / (pt * em)));
    const rows = lines.reduce((n, line) => n + Math.max(1, Math.ceil(line.length / perLine)), 0);
    return (rows * pt * 1.22) / 72 + lines.length * gap;
}

/**
 * The words that name an entity: "Person B: Mutual fund" is named by itself, "Person B" and "Mutual fund", so a column
 * headed "Mutual fund (12%)" and a series named "Person B" both take its colour.
 */
export function entityKeys(name: string): string[] {
    const whole = name.trim().toLowerCase();
    const parts = whole.split(/\s*[:·|(—–]\s*|\s+-\s+|\)/).map((part) => part.trim()).filter((part) => part.length >= 3);
    // "Mutual fund" is also written MF, "fixed deposit" FD: the initials of a name of two or three real words.
    const initials = parts.flatMap((part) => {
        const words = part.split(/\s+/);
        return words.length >= 2 && words.length <= 3 && words.every((w) => w.length >= 3) ? [words.map((w) => w[0]).join('')] : [];
    });
    return [...new Set([whole, ...parts, ...initials])];
}

/** The colour of the one entity a text names; none when it names none, or more than one ("House vs mutual fund"). */
export function entityColor(entities: { keys: string[]; color: string }[], text: string | undefined): string | undefined {
    if (!text || !entities.length) {
        return undefined;
    }
    const low = text.toLowerCase();
    // Initials count only as a word of their own: "MF" in "MF return", not the "mf" inside another word.
    const names = (k: string) => (k.length <= 3 ? new RegExp(`(^|[^a-z0-9])${k}([^a-z0-9]|$)`).test(low) : low.includes(k));
    const hits = entities.filter((e) => e.keys.some(names));
    return hits.length === 1 ? hits[0]!.color : undefined;
}

/**
 * The colour for item i: its entity's when its text names one; otherwise, in an analysis deck, the one steady colour
 * (cycling colours carried no meaning and read as random), else the next accent.
 */
function tone(c: Ctx, text: string | undefined, i: number): string {
    return entityColor(c.entities, text) ?? c.t.neutral ?? c.t.accents[i % c.t.accents.length]!;
}

/** A lighter shade of a colour, `amount` of the way to white: a second series of the same entity. */
export function tint(hex: string, amount: number): string {
    return [0, 2, 4]
        .map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) + (255 - parseInt(hex.slice(i, i + 2), 16)) * amount))
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
}

/** White or near-black, whichever reads on a fill. */
function ink(fill: string): string {
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(fill.slice(i, i + 2), 16) / 255);
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.6 ? '111111' : 'FFFFFF';
}

type Slide = ReturnType<PptxGenJS['addSlide']>;

interface Ctx {
    pptx: PptxGenJS;
    t: Theme;
    /** Where picture paths are looked up, in order: beside the deck, then the project folder. */
    roots: string[];
    missing: string[];
    /** The things the deck compares, each with the words that name it and its one colour. */
    entities: { keys: string[]; color: string }[];
}

/** Where content goes on a slide: beside its picture panel, when it has one. */
interface Area {
    x: number;
    w: number;
    panel?: { x: number; w: number };
}

function areaFor(s: SlideSpec, n: number): Area {
    if (!hasPicture(s) || !PANEL_LAYOUTS.has(s.layout)) {
        return { x: M, w: W - 2 * M };
    }
    const pw = W * PANEL;
    const left = (s.imageSide ?? (n % 2 === 0 ? 'right' : 'right')) === 'left';
    return left ? { x: pw + M, w: W - pw - 2 * M, panel: { x: 0, w: pw } } : { x: M, w: W - pw - 2 * M, panel: { x: W - pw, w: pw } };
}

/** How wide a pill of this text is drawn. */
const pillWidth = (text: string, size = 10) => Math.min(6.5, 0.42 + text.length * size * 0.0098);

/** Chips saying what each colour stands for, right-aligned on one line. */
function legendChips(slide: Slide, c: Ctx, area: Area, items: string[], y: number): void {
    const widths = items.map((label) => 0.5 + label.length * 0.072);
    let x = area.x + area.w - widths.reduce((sum, w) => sum + w + 0.12, -0.12);
    items.forEach((label, i) => {
        const w = widths[i]!;
        const color = tone(c, label, i);
        slide.addShape(c.pptx.ShapeType.roundRect, { x, y, w, h: 0.28, rectRadius: 0.14, fill: { color: c.t.bg }, line: { color: c.t.line, width: 0.75 } });
        slide.addShape(c.pptx.ShapeType.ellipse, { x: x + 0.12, y: y + 0.09, w: 0.1, h: 0.1, fill: { color }, line: { type: 'none' } });
        slide.addText(label, { x: x + 0.28, y, w: w - 0.32, h: 0.28, fontFace: c.t.tag, fontSize: 9, color: c.t.muted, valign: 'middle', margin: 0 });
        x += w + 0.12;
    });
}

function pill(slide: Slide, c: Ctx, text: string, x: number, y: number, fill: string, size = 10): number {
    const label = text.toUpperCase();
    const w = pillWidth(label, size);
    slide.addShape(c.pptx.ShapeType.roundRect, { x, y, w, h: 0.3, rectRadius: 0.15, fill: { color: fill }, line: { type: 'none' } });
    slide.addText(label, { x, y, w, h: 0.3, fontFace: c.t.tag, fontSize: size, color: ink(fill), bold: true, align: 'center', valign: 'middle', charSpacing: 1, margin: 0 });
    return w;
}

/** The title with its tag above it; returns where the content starts. */
function header(slide: Slide, c: Ctx, area: Area, title: string, kicker?: string): number {
    let y = 0.55;
    if (kicker && c.t.analysis) {
        slide.addText(kicker.toUpperCase(), { x: area.x, y, w: area.w, h: 0.28, fontFace: c.t.tag, fontSize: 10, color: c.t.accents[1]!, bold: true, charSpacing: 1.5, margin: 0 });
        y += 0.38;
    } else if (kicker) {
        pill(slide, c, kicker, area.x, y, c.t.accents[0]!);
        y += 0.45;
    }
    const size = c.t.analysis ? fitFont([title], area.w, 1.0, 26, 20, 0, 0.55) : fitFont([title], area.w, 1.0, 32, 22, 0, c.t.head === 'Consolas' ? 0.6 : 0.5);
    slide.addText(title, { x: area.x, y, w: area.w, h: 1.0, fontFace: c.t.head, fontSize: size, color: c.t.text, valign: 'top', margin: 0, fit: 'shrink' });
    const lines = Math.max(1, Math.ceil(title.length / Math.floor((area.w * 72) / (size * 0.5))));
    return y + (lines * size * 1.25) / 72 + 0.4;
}

function footer(slide: Slide, c: Ctx, area: Area, deckTitle: string, n: number): void {
    slide.addText(deckTitle, { x: area.x, y: H - 0.42, w: area.w - 1, h: 0.25, fontFace: c.t.body, fontSize: 9, color: c.t.muted, margin: 0 });
    slide.addText(String(n), { x: area.x + area.w - 1, y: H - 0.42, w: 1, h: 0.25, fontFace: c.t.body, fontSize: 9, color: c.t.muted, align: 'right', margin: 0 });
}

function bulletList(slide: Slide, c: Ctx, points: string[], x: number, y: number, w: number, h: number, max = 22): void {
    const pt = fitFont(points, w - 0.35, h, max, 13, 0.14);
    slide.addText(
        points.map((p) => ({ text: p, options: { bullet: { code: '25A0', indent: pt * 1.1 }, paraSpaceAfter: pt * 0.6 } })),
        { x, y, w, h, fontFace: c.t.body, fontSize: pt, color: c.t.text, valign: 'top', margin: 0 },
    );
}

/**
 * A soft glow of the accent behind a statement or a number (Stage), centred on cx, cy. Slides have no soft edges that
 * every viewer draws, so it is ten faint ellipses stacked, each adding a little colour: three strong ones showed as rings.
 */
function glow(slide: Slide, c: Ctx, cx: number, cy: number, w: number, h: number): void {
    const layers = 10;
    for (let i = 0; i < layers; i++) {
        const scale = 1 - (i / layers) * 0.72;
        slide.addShape(c.pptx.ShapeType.ellipse, { x: cx - (w * scale) / 2, y: cy - (h * scale) / 2, w: w * scale, h: h * scale, fill: { color: c.t.accents[0]!, transparency: 97 }, line: { type: 'none' } });
    }
}

function card(slide: Slide, c: Ctx, x: number, y: number, w: number, h: number, rule?: string): void {
    // Signal draws square boxes with hairlines, as a newspaper does; the others round them a little.
    slide.addShape(c.t.signal ? c.pptx.ShapeType.rect : c.pptx.ShapeType.roundRect, { x, y, w, h, ...(c.t.signal ? {} : { rectRadius: 0.08 }), fill: { color: c.t.surface }, line: c.t.dark ? { type: 'none' } : { color: c.t.line, width: 0.75 } });
    if (rule) {slide.addShape(c.pptx.ShapeType.rect, { x: x + 0.02, y, w: w - 0.04, h: 0.06, fill: { color: rule }, line: { type: 'none' } });}
}

/** A figure on a card: what it is in small capitals, the figure in its entity's colour, and a line on what it means. */
function kpiCard(slide: Slide, c: Ctx, k: Kpi, x: number, y: number, w: number, h: number, i: number): void {
    const color = tone(c, `${k.label} ${k.value}`, i);
    card(slide, c, x, y, w, h);
    slide.addShape(c.pptx.ShapeType.rect, { x, y, w: 0.06, h, fill: { color }, line: { type: 'none' } });
    const inner = w - 0.45;
    const small = h < 1.75;
    const pad = small ? 0.1 : 0.18;
    const valueH = small ? 0.42 : 0.62;
    slide.addText(k.label.toUpperCase(), { x: x + 0.28, y: y + pad, w: inner, h: 0.26, fontFace: c.t.tag, fontSize: 9, color: c.t.muted, bold: true, charSpacing: 1, margin: 0 });
    const vy = y + pad + 0.28;
    slide.addText(k.value, { x: x + 0.28, y: vy, w: inner, h: valueH, fontFace: c.t.head, fontSize: fitFont([k.value], inner, valueH, small ? 24 : 30, 14, 0, 0.6), color, valign: 'top', margin: 0 });
    if (k.note) {
        const ny = vy + valueH + 0.04;
        const nh = Math.max(0.22, y + h - ny - 0.08);
        slide.addText(k.note, { x: x + 0.28, y: ny, w: inner, h: nh, fontFace: c.t.body, fontSize: fitFont([k.note], inner, nh, small ? 10.5 : 12, 8, 0), color: c.t.muted, valign: 'top', margin: 0 });
    }
}

/** Figures stacked down a side panel, beside a chart or bars. */
function kpiStack(slide: Slide, c: Ctx, kpis: Kpi[], x: number, y: number, w: number, h: number): void {
    const gap = 0.25;
    const ch = Math.min(2.2, (h - gap * (kpis.length - 1)) / kpis.length);
    kpis.forEach((k, i) => kpiCard(slide, c, k, x, y + i * (ch + gap), w, ch, i));
}

/** A line icon in a tinted circle, drawn as a native shape; false when there is no such icon. */
function iconBadge(slide: Slide, c: Ctx, name: string | undefined, x: number, y: number, color: string, d = 0.62): boolean {
    const size = d * 0.56;
    const points = name ? iconPoints(name, size) : undefined;
    if (!points) {return false;}
    slide.addShape(c.pptx.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color, transparency: c.t.dark ? 78 : 86 }, line: { type: 'none' } });
    // 'custGeom' is in PptxGenJS but missing from its type list.
    slide.addShape('custGeom' as never, {
        x: x + (d - size) / 2,
        y: y + (d - size) / 2,
        w: size,
        h: size,
        points: points as never,
        line: { color, width: 1.6 },
        fill: { type: 'none' } as never,
    });
    return true;
}

async function loadPicture(c: Ctx, file: string | undefined): Promise<{ data: string; ratio: number } | undefined> {
    if (!file) {return undefined;}
    let bytes: Buffer | undefined;
    for (const root of c.roots) {
        bytes = await readFile(path.resolve(root, file)).catch(() => undefined);
        if (bytes) {break;}
    }
    if (!bytes) {return undefined;}
    try {
        const size = imageSize(bytes);
        if (!size.width || !size.height) {return undefined;}
        const ext = (path.extname(file).slice(1) || 'png').toLowerCase().replace('jpg', 'jpeg');
        return { data: `image/${ext};base64,${bytes.toString('base64')}`, ratio: size.height / size.width };
    } catch {
        return undefined;
    }
}

/** A real picture cropped to its frame, or a labelled frame saying what belongs there. */
async function picture(slide: Slide, c: Ctx, file: string | undefined, note: string | undefined, credit: string | undefined, x: number, y: number, w: number, h: number, bleed = false): Promise<void> {
    const pic = await loadPicture(c, file);
    if (pic) {
        slide.addImage({ data: pic.data, x, y, w, h: w * pic.ratio, sizing: { type: 'cover', w, h } });
        if (credit) {
            if (bleed) {
                slide.addText(credit, { x: x + 0.15, y: y + h - 0.32, w: w - 0.3, h: 0.24, fontFace: c.t.body, fontSize: 8, color: 'FFFFFF', margin: [0, 4, 0, 4], fill: { color: '000000', transparency: 55 } });
            } else {
                slide.addText(credit, { x, y: y + h + 0.04, w, h: 0.22, fontFace: c.t.body, fontSize: 8, color: c.t.muted, margin: 0 });
            }
        }
        return;
    }
    const what = note ?? file ?? 'a picture';
    c.missing.push(what);
    slide.addShape(c.pptx.ShapeType.rect, { x, y, w, h, fill: { color: c.t.surface }, line: { color: c.t.muted, width: 1, dashType: 'dash' } });
    slide.addText(`Image: ${what}`, { x: x + 0.3, y, w: w - 0.6, h, fontFace: c.t.body, fontSize: 14, color: c.t.muted, align: 'center', valign: 'middle', margin: 0 });
}

function callout(slide: Slide, c: Ctx, area: Area, text: string): void {
    const y = BOTTOM - 0.62;
    const color = c.t.neutral ?? c.t.accents[0]!;
    slide.addShape(c.pptx.ShapeType.rect, { x: area.x, y, w: area.w, h: 0.58, fill: { color, transparency: c.t.dark ? 70 : 88 }, line: { type: 'none' } });
    slide.addShape(c.pptx.ShapeType.rect, { x: area.x, y, w: 0.07, h: 0.58, fill: { color }, line: { type: 'none' } });
    const colon = text.indexOf(':');
    const runs = colon > 0 && colon < 40 ? [{ text: text.slice(0, colon + 1), options: { bold: true } }, { text: text.slice(colon + 1) }] : [{ text }];
    slide.addText(runs, { x: area.x + 0.25, y, w: area.w - 0.4, h: 0.58, fontFace: c.t.body, fontSize: fitFont([text], area.w - 0.4, 0.5, 15, 11, 0), color: c.t.text, valign: 'middle', margin: 0 });
}

// ---------------------------------------------------------------- slides

async function drawSlide(c: Ctx, spec: DeckSpec, s: SlideSpec, n: number): Promise<void> {
    const { pptx, t } = c;
    const slide = pptx.addSlide();
    slide.background = { color: t.bg };
    const area: Area = t.analysis ? { x: M, w: W - 2 * M } : areaFor(s, n);
    const bottom = s.callout ? BOTTOM - 0.8 : BOTTOM;
    const title = s.title ?? '';
    if (area.panel && s.layout !== 'title') {
        await picture(slide, c, s.image, s.imageNote, s.credit, area.panel.x, 0, area.panel.w, H, true);
    }
    switch (s.layout) {
        case 'title': {
            const text = title || spec.title;
            const sub = s.subtitle ?? spec.subtitle;
            if (t.signal) {
                // A newspaper's front: a heavy black rule, what this is in the signal colour, the question in a serif
                // headline, the standfirst under it, and the things compared in square boxes, each with its colour bar.
                slide.background = { color: t.bg };
                slide.addShape(pptx.ShapeType.rect, { x: M, y: 0.62, w: W - 2 * M, h: 0.07, fill: { color: t.text }, line: { type: 'none' } });
                if (s.label) {slide.addText(s.label.toUpperCase(), { x: M, y: 0.86, w: 10, h: 0.3, fontFace: t.tag, fontSize: 11, color: t.accents[0], bold: true, charSpacing: 1.5, margin: 0 });}
                const titleW = 10.4;
                slide.addText(text, { x: M, y: 1.3, w: titleW, h: 2.1, fontFace: t.head, fontSize: fitFont([text], titleW, 2.1, 44, 28, 0, 0.52), color: t.text, valign: 'top', margin: 0 });
                if (sub) {slide.addText(sub, { x: M, y: 3.5, w: 9.2, h: 0.9, fontFace: t.body, fontSize: fitFont([sub], 9.2, 0.9, 17, 12, 0), color: t.muted, valign: 'top', margin: 0 });}
                const cards = (s.cards ?? []).slice(0, 3);
                if (cards.length) {
                    const gap = 0.3;
                    const cw = Math.min(4.4, (W - 2 * M - gap * (cards.length - 1)) / cards.length);
                    const y = 4.65;
                    const ch = 1.75;
                    cards.forEach((k, i) => {
                        const x = M + i * (cw + gap);
                        slide.addShape(pptx.ShapeType.rect, { x, y, w: cw, h: ch, fill: { color: t.surface }, line: { color: t.line, width: 0.75 } });
                        slide.addShape(pptx.ShapeType.rect, { x, y, w: cw, h: 0.06, fill: { color: tone(c, k.heading, i) }, line: { type: 'none' } });
                        slide.addText(k.heading, { x: x + 0.25, y: y + 0.22, w: cw - 0.45, h: 0.4, fontFace: t.head, fontSize: 17, color: t.text, margin: 0 });
                        if (k.label) {slide.addText(k.label.toUpperCase(), { x: x + 0.25, y: y + 0.64, w: cw - 0.45, h: 0.25, fontFace: t.tag, fontSize: 10, bold: true, color: tone(c, k.heading, i), charSpacing: 1, margin: 0 });}
                        const ty = y + (k.label ? 0.95 : 0.7);
                        slide.addText(k.text, { x: x + 0.25, y: ty, w: cw - 0.45, h: y + ch - ty - 0.15, fontFace: t.body, fontSize: fitFont([k.text], cw - 0.45, y + ch - ty - 0.15, 13, 10, 0), color: t.muted, valign: 'top', margin: 0 });
                    });
                }
                if (s.detail) {slide.addText(s.detail, { x: M, y: H - 0.6, w: 10, h: 0.3, fontFace: t.body, fontSize: 10, color: t.muted, margin: 0 });}
                break;
            }
            if (t.stage && !hasPicture(s)) {
                // A keynote's first slide: the statement centred and large, a soft glow of the accent behind it.
                slide.background = { color: t.bg };
                glow(slide, c, W / 2, H / 2 - 0.2, 8.5, 4.6);
                if (s.label) {slide.addText(s.label.toUpperCase(), { x: 1, y: 1.35, w: W - 2, h: 0.35, fontFace: t.tag, fontSize: 12, color: t.accents[0], bold: true, charSpacing: 3, align: 'center', margin: 0 });}
                slide.addText(text, { x: 1.2, y: 1.85, w: W - 2.4, h: 2.9, fontFace: t.head, fontSize: fitFont([text], W - 2.4, 2.9, 60, 34, 0, 0.52), color: t.text, align: 'center', valign: 'middle', margin: 0 });
                if (sub) {slide.addText(sub, { x: 2, y: 4.95, w: W - 4, h: 0.9, fontFace: t.body, fontSize: fitFont([sub], W - 4, 0.9, 20, 14, 0), color: t.muted, align: 'center', valign: 'top', margin: 0 });}
                if (s.detail) {slide.addText(s.detail, { x: 1, y: H - 0.85, w: W - 2, h: 0.35, fontFace: t.tag, fontSize: 12, color: t.muted, align: 'center', margin: 0 });}
                break;
            }
            if (t.analysis) {
                // A navy page: what this is in a quiet line, the question as the title, one line on what it shows, and the
                // things compared as cards along the bottom, each in its colour.
                slide.background = { color: t.titleBg! };
                if (s.label) {slide.addText(s.label.toUpperCase(), { x: M, y: 0.8, w: 10, h: 0.3, fontFace: t.tag, fontSize: 11, color: tint(t.accents[1]!, 0.4), bold: true, charSpacing: 1.5, margin: 0 });}
                const titleW = 9.6;
                slide.addText(text, { x: M, y: 1.2, w: titleW, h: 2.0, fontFace: t.head, fontSize: fitFont([text], titleW, 2.0, 40, 26, 0, 0.55), color: 'FFFFFF', valign: 'top', margin: 0 });
                if (sub) {slide.addText(sub, { x: M, y: 3.3, w: 8.6, h: 0.9, fontFace: t.body, fontSize: fitFont([sub], 8.6, 0.9, 16, 12, 0), color: 'C9D2DC', valign: 'top', margin: 0 });}
                const cards = (s.cards ?? []).slice(0, 3);
                if (cards.length) {
                    const gap = 0.3;
                    const cw = Math.min(4.4, (W - 2 * M - gap * (cards.length - 1)) / cards.length);
                    const y = 4.6;
                    const ch = 1.8;
                    cards.forEach((k, i) => {
                        const x = M + i * (cw + gap);
                        slide.addShape(pptx.ShapeType.rect, { x, y, w: cw, h: ch, fill: { color: '22364F' }, line: { type: 'none' } });
                        slide.addShape(pptx.ShapeType.rect, { x, y, w: 0.07, h: ch, fill: { color: tone(c, k.heading, i) }, line: { type: 'none' } });
                        slide.addText(k.heading, { x: x + 0.3, y: y + 0.2, w: cw - 0.5, h: 0.4, fontFace: t.head, fontSize: 17, color: 'FFFFFF', margin: 0 });
                        if (k.label) {slide.addText(k.label.toUpperCase(), { x: x + 0.3, y: y + 0.62, w: cw - 0.5, h: 0.25, fontFace: t.tag, fontSize: 10.5, bold: true, color: tint(tone(c, k.heading, i), 0.35), charSpacing: 1, margin: 0 });}
                        const ty = y + (k.label ? 0.95 : 0.7);
                        slide.addText(k.text, { x: x + 0.3, y: ty, w: cw - 0.5, h: y + ch - ty - 0.15, fontFace: t.body, fontSize: fitFont([k.text], cw - 0.5, y + ch - ty - 0.15, 13, 10, 0), color: 'DCE3EA', valign: 'top', margin: 0 });
                    });
                }
                if (s.detail) {slide.addText(s.detail, { x: M, y: H - 0.6, w: 10, h: 0.3, fontFace: t.body, fontSize: 10, color: '9FB0C2', margin: 0 });}
                break;
            }
            if (hasPicture(s)) {
                const pw = W * PANEL;
                await picture(slide, c, s.image, s.imageNote, s.credit, 0, 0, pw, H, true);
                const x = pw + 0.7;
                const w = W - x - M;
                slide.addText(text, { x, y: 2.0, w, h: 2.4, fontFace: t.head, fontSize: fitFont([text], w, 2.4, 44, 28, 0, 0.5), color: t.text, valign: 'bottom', margin: 0 });
                if (sub) {slide.addText(sub, { x, y: 4.6, w, h: 1.1, fontFace: t.body, fontSize: 16, color: t.muted, valign: 'top', margin: 0 });}
                if (s.detail) {slide.addText(s.detail, { x, y: 6.3, w, h: 0.4, fontFace: t.tag, fontSize: 11, color: t.accents[0], margin: 0 });}
            } else {
                const fill = t.titleBg ?? t.bg;
                const fg = t.titleBg ? ink(fill) : t.text;
                slide.background = { color: fill };
                if (s.label) {pill(slide, c, s.label, M, 0.8, t.titleBg ? t.accents[1]! : t.accents[0]!);}
                slide.addText(text, { x: M, y: 1.6, w: 8.6, h: 2.8, fontFace: t.head, fontSize: fitFont([text], 8.6, 2.8, 48, 30, 0, 0.5), color: fg, valign: 'bottom', margin: 0 });
                if (sub) {slide.addText(sub, { x: M, y: 4.6, w: 8.2, h: 1.0, fontFace: t.body, fontSize: 18, color: t.titleBg ? fg : t.muted, valign: 'top', margin: 0 });}
                const lineColor = t.titleBg ? t.accents[1]! : t.accents[0]!;
                slide.addShape(pptx.ShapeType.line, { x: M, y: 6.55, w: 6, h: 0, line: { color: lineColor, width: 3 } });
                slide.addShape(pptx.ShapeType.ellipse, { x: M + 5.3, y: 6.39, w: 0.32, h: 0.32, fill: { color: fill }, line: { color: lineColor, width: 3 } });
                if (s.detail) {slide.addText(s.detail, { x: M, y: 5.85, w: 8, h: 0.4, fontFace: t.tag, fontSize: 12, color: t.titleBg ? fg : t.accents[0], margin: 0 });}
            }
            break;
        }
        case 'section': {
            if (t.stage) {
                glow(slide, c, W / 2, H / 2, 7, 3.8);
                slide.addText(String(n).padStart(2, '0'), { x: 1, y: 1.6, w: W - 2, h: 0.6, fontFace: t.tag, fontSize: 18, color: t.accents[0], bold: true, charSpacing: 4, align: 'center', margin: 0 });
                slide.addText(title, { x: 1, y: 2.3, w: W - 2, h: 2.2, fontFace: t.head, fontSize: fitFont([title], W - 2, 2.2, 66, 36, 0, 0.52), color: t.text, align: 'center', valign: 'middle', margin: 0 });
                if (s.subtitle) {slide.addText(s.subtitle, { x: 2, y: 4.7, w: W - 4, h: 0.9, fontFace: t.body, fontSize: 18, color: t.muted, align: 'center', valign: 'top', margin: 0 });}
                break;
            }
            slide.addText(String(n).padStart(2, '0'), { x: area.x, y: 1.9, w: 3, h: 1.4, fontFace: t.head, fontSize: 72, color: t.accents[0], margin: 0 });
            slide.addText(title, { x: area.x, y: 3.4, w: area.w, h: 1.2, fontFace: t.head, fontSize: 40, color: t.text, valign: 'top', margin: 0 });
            if (s.subtitle) {slide.addText(s.subtitle, { x: area.x, y: 4.65, w: Math.min(9, area.w), h: 1, fontFace: t.body, fontSize: 18, color: t.muted, valign: 'top', margin: 0 });}
            break;
        }
        case 'bullets': {
            const top = header(slide, c, area, title, s.subtitle);
            bulletList(slide, c, s.points ?? [], area.x, top, area.w, bottom - top);
            break;
        }
        case 'cards': {
            const top = header(slide, c, area, title, s.subtitle);
            const cards = s.cards ?? [];
            // Four cards sit in a 2 x 2 grid, as Gamma lays them out, unless they are only a few words each.
            const grid = cards.length === 4 && (!!area.panel || cards.reduce((n2, k) => n2 + k.text.length, 0) / cards.length > 40);
            const cols = grid ? 2 : cards.length;
            const rows = grid ? 2 : 1;
            const gap = 0.25;
            const cw = (area.w - gap * (cols - 1)) / cols;
            const room = (bottom - top - gap * (rows - 1)) / rows;
            const textW = cw - 0.6;
            // A single row of short cards has room to spare: larger type fills it instead of leaving half the slide empty.
            const textPt = Math.min(...cards.map((k) => fitFont([k.text], textW, room - 1.9, grid ? 16 : 19, 11, 0)));
            const headPt = Math.min(...cards.map((k) => fitFont([k.heading], textW, 0.7, grid ? 19 : 22, 13, 0)));
            const lead = cards.some((k) => k.icon && iconPoints(k.icon, 1)) ? 0.8 : 0.6;
            const needed = 0.3 + lead + Math.max(...cards.map((k) => textHeight([k.heading], textW, headPt))) + 0.2 + Math.max(...cards.map((k) => textHeight([k.text], textW, textPt))) + 0.4;
            const ch = Math.min(room, Math.max(2.0, needed));
            cards.forEach((k, i) => {
                const x = area.x + (i % cols) * (cw + gap);
                const y = top + Math.floor(i / cols) * (ch + gap);
                const color = tone(c, k.heading, i);
                card(slide, c, x, y, cw, ch, color);
                let ty = y + 0.3;
                if (iconBadge(slide, c, k.icon, x + 0.3, ty, color)) {
                    ty += 0.8;
                } else if (k.label) {
                    pill(slide, c, k.label, x + 0.3, ty, color);
                    ty += 0.5;
                } else {
                    slide.addText(String(i + 1).padStart(2, '0'), { x: x + 0.3, y: ty, w: 1.2, h: 0.5, fontFace: t.head, fontSize: 24, color, margin: 0 });
                    ty += 0.6;
                }
                const headH = textHeight([k.heading], textW, headPt) + 0.15;
                slide.addText(k.heading, { x: x + 0.3, y: ty, w: textW, h: headH, fontFace: t.head, fontSize: headPt, color: t.text, valign: 'top', margin: 0 });
                slide.addText(k.text, { x: x + 0.3, y: ty + headH + 0.05, w: textW, h: Math.max(0.5, y + ch - ty - headH - 0.3), fontFace: t.body, fontSize: textPt, color: t.muted, valign: 'top', margin: 0 });
            });
            break;
        }
        case 'two_columns': {
            const top = header(slide, c, area, title, s.subtitle);
            const gap = 0.35;
            const colW = (area.w - gap) / 2;
            const listH = bottom - top - 1.2;
            const pt = Math.min(fitFont(s.left!.points, colW - 1.05, listH, 18, 13, 0.14), fitFont(s.right!.points, colW - 1.05, listH, 18, 13, 0.14));
            const used = Math.max(...[s.left!, s.right!].map((col) => textHeight(col.points, colW - 1.05, pt, (pt * 0.6) / 72)));
            const colH = Math.min(bottom - top, Math.max(2.4, 1.0 + used + 0.5));
            [s.left!, s.right!].forEach((col, k) => {
                const x = area.x + k * (colW + gap);
                const color = t.accents[k]!;
                card(slide, c, x, top, colW, colH, color);
                slide.addText(col.heading, { x: x + 0.35, y: top + 0.3, w: colW - 0.7, h: 0.55, fontFace: t.head, fontSize: 20, color, margin: 0 });
                bulletList(slide, c, col.points, x + 0.35, top + 1.0, colW - 0.7, colH - 1.2, pt);
            });
            break;
        }
        case 'steps': {
            const top = header(slide, c, area, title, s.subtitle);
            const steps = s.steps ?? [];
            const rowH = (bottom - top) / steps.length;
            // Measured in the box the text is drawn in (it was sized for one 0.15 in taller, so it ran over the next rule).
            const textPt = Math.min(...steps.map((st) => fitFont([st.text], area.w - 1.0, Math.max(0.3, rowH - 0.7), 15, 10, 0)));
            steps.forEach((st, i) => {
                const y = top + i * rowH;
                const color = tone(c, st.heading ?? st.text, i);
                slide.addText(st.label ?? String(i + 1).padStart(2, '0'), { x: area.x, y, w: 0.9, h: 0.35, fontFace: t.tag, fontSize: 12, color, bold: true, margin: 0 });
                slide.addShape(pptx.ShapeType.line, { x: area.x + 1.0, y: y + 0.17, w: area.w - 1.0, h: 0, line: { color: color, width: 1.25 } });
                slide.addText(st.heading ?? '', { x: area.x + 1.0, y: y + 0.25, w: area.w - 1.0, h: 0.4, fontFace: t.head, fontSize: 17, color: t.text, margin: 0 });
                slide.addText(st.text, { x: area.x + 1.0, y: y + 0.65, w: area.w - 1.0, h: Math.max(0.3, rowH - 0.7), fontFace: t.body, fontSize: textPt, color: t.muted, valign: 'top', margin: 0 });
            });
            break;
        }
        case 'timeline': {
            const top = header(slide, c, area, title, s.subtitle);
            const steps = s.steps ?? [];
            if (area.panel) {
                // Beside a picture: a vertical line with a numbered square per step.
                const rowH = (bottom - top) / steps.length;
                slide.addShape(pptx.ShapeType.line, { x: area.x + 0.2, y: top + 0.15, w: 0, h: bottom - top - rowH * 0.5, line: { color: t.line, width: 2 } });
                steps.forEach((st, i) => {
                    const y = top + i * rowH;
                    const color = tone(c, st.label ?? st.text, i);
                    slide.addShape(pptx.ShapeType.rect, { x: area.x, y, w: 0.4, h: 0.4, fill: { color }, line: { type: 'none' } });
                    slide.addText(String(i + 1), { x: area.x, y, w: 0.4, h: 0.4, fontFace: t.tag, fontSize: 13, bold: true, color: ink(color), align: 'center', valign: 'middle', margin: 0 });
                    slide.addText(st.label ?? '', { x: area.x + 0.65, y: y - 0.02, w: area.w - 0.65, h: 0.4, fontFace: t.head, fontSize: 17, color: t.text, margin: 0 });
                    slide.addText(st.text, { x: area.x + 0.65, y: y + 0.4, w: area.w - 0.65, h: Math.max(0.3, rowH - 0.5), fontFace: t.body, fontSize: fitFont([st.text], area.w - 0.65, rowH - 0.5, 14, 10, 0), color: t.muted, valign: 'top', margin: 0 });
                });
                break;
            }
            const textW = Math.min(2.6, area.w / steps.length - 0.15);
            const x0 = area.x + textW / 2;
            const span = area.w - textW;
            const lineY = top + (bottom - top) * 0.38;
            slide.addShape(pptx.ShapeType.line, { x: x0, y: lineY, w: span, h: 0, line: { color: t.line, width: 3 } });
            const stepW = span / Math.max(1, steps.length - 1);
            const textPt = Math.min(...steps.map((st) => fitFont([st.text], textW, 2.2, 15, 11, 0)));
            steps.forEach((st, i) => {
                const cx = x0 + i * stepW;
                const color = tone(c, st.label ?? st.text, i);
                slide.addShape(pptx.ShapeType.ellipse, { x: cx - 0.2, y: lineY - 0.2, w: 0.4, h: 0.4, fill: { color }, line: { color: t.bg, width: 3 } });
                slide.addText(st.label ?? '', { x: cx - textW / 2, y: lineY - 1.0, w: textW, h: 0.6, fontFace: t.head, fontSize: 18, color: t.text, align: 'center', valign: 'bottom', margin: 0 });
                slide.addText(st.text, { x: cx - textW / 2, y: lineY + 0.4, w: textW, h: bottom - lineY - 0.5, fontFace: t.body, fontSize: textPt, color: t.muted, align: 'center', valign: 'top', margin: 0 });
            });
            break;
        }
        case 'table': {
            const top = header(slide, c, area, title, s.subtitle);
            if (s.legend?.length) {legendChips(slide, c, area, s.legend, top - 0.42);}
            const table = s.table!;
            const cols = table.columns.length;
            const firstW = Math.min(3, area.w * 0.24);
            const colW = [firstW, ...Array(cols - 1).fill((area.w - firstW) / (cols - 1))];
            const rowH = Math.min(1.15, (bottom - top - 0.5) / table.rows.length);
            const cellPt = Math.min(...table.rows.flatMap((row) => row.map((cell, k) => fitFont([cell], colW[k]! - 0.2, rowH - 0.15, 16, 11, 0))));
            const border = (bottomColor: string) => [{ type: 'none' as const }, { type: 'none' as const }, { type: 'solid' as const, pt: 0.75, color: bottomColor }, { type: 'none' as const }];
            const head = table.columns.map((col) => ({ text: col.toUpperCase(), options: { fontFace: t.tag, fontSize: 11, bold: true, color: t.muted, border: border(t.text) } }));
            const body = table.rows.map((row, r) =>
                row.map((cell, k) => ({
                    text: cell,
                    options: k === 0 ? { fontFace: t.head, fontSize: cellPt, bold: true, color: tone(c, row[0], r), border: border(t.line) } : { fontFace: t.body, fontSize: cellPt, color: t.text, border: border(t.line) },
                })),
            );
            slide.addTable([head, ...body] as never, { x: area.x, y: top, w: area.w, colW, rowH: [0.45, ...table.rows.map(() => rowH)], valign: 'middle', margin: [4, 10, 4, 0] as never, autoPage: false });
            break;
        }
        case 'matrix': {
            const top = header(slide, c, area, title, s.subtitle);
            if (s.legend?.length) {legendChips(slide, c, area, s.legend, top - 0.42);}
            const mx = s.matrix!;
            const cols = mx.columns.length;
            const tagW = Math.min(2.1, area.w * 0.18);
            const cellW = (area.w - tagW) / Math.max(1, cols - 1);
            mx.columns.forEach((col, k) => {
                const x = k === 0 ? area.x + 0.25 : area.x + tagW + (k - 1) * cellW;
                slide.addText(col, { x, y: top, w: k === 0 ? tagW - 0.25 : cellW - 0.2, h: 0.4, fontFace: t.body, fontSize: 12, bold: true, color: t.text, valign: 'middle', margin: 0 });
            });
            slide.addShape(pptx.ShapeType.line, { x: area.x, y: top + 0.45, w: area.w, h: 0, line: { color: t.line, width: 1 } });
            const rowH = Math.min(1.3, (bottom - top - 0.55) / mx.rows.length);
            const headPt = Math.min(...mx.rows.flatMap((row) => row.cells.map((cell) => fitFont([cell.heading], cellW - 0.3, 0.42, 15, 11, 0))));
            const textPt = Math.min(...mx.rows.flatMap((row) => row.cells.map((cell) => fitFont([cell.text ?? ''], cellW - 0.3, rowH - 0.62, 12, 9, 0))));
            mx.rows.forEach((row, r) => {
                const y = top + 0.55 + r * rowH;
                const color = t.accents[r % t.accents.length]!;
                slide.addShape(pptx.ShapeType.rect, { x: area.x, y: y + 0.06, w: 0.06, h: rowH - 0.12, fill: { color }, line: { type: 'none' } });
                pill(slide, c, row.tag, area.x + 0.25, y + (rowH - 0.3) / 2, color, 9);
                row.cells.forEach((cell, k) => {
                    const x = area.x + tagW + k * cellW;
                    slide.addText(cell.heading, { x, y: y + 0.1, w: cellW - 0.3, h: 0.42, fontFace: t.head, fontSize: headPt, bold: true, color: t.text, valign: 'top', margin: 0 });
                    if (cell.text) {slide.addText(cell.text, { x, y: y + 0.52, w: cellW - 0.3, h: rowH - 0.6, fontFace: t.body, fontSize: textPt, color: t.muted, valign: 'top', margin: 0 });}
                });
                if (r < mx.rows.length - 1) {slide.addShape(pptx.ShapeType.line, { x: area.x + 0.25, y: y + rowH, w: area.w - 0.25, h: 0, line: { color: t.line, width: 0.75 } });}
            });
            break;
        }
        case 'quote_panels': {
            const top = header(slide, c, area, title, s.subtitle);
            const panels = s.panels ?? [];
            const leftW = area.w * 0.36;
            const gap = 0.55;
            const rightX = area.x + leftW + gap;
            const rightW = area.w - leftW - gap;
            const color = t.accents[2 % t.accents.length]!;
            const qh = Math.min(3.0, bottom - top);
            const qy = top + (bottom - top - qh) / 2;
            slide.addShape(pptx.ShapeType.rect, { x: area.x, y: qy, w: leftW, h: qh, fill: { color, transparency: t.dark ? 75 : 88 }, line: { type: 'none' } });
            slide.addShape(pptx.ShapeType.rect, { x: area.x, y: qy, w: 0.07, h: qh, fill: { color }, line: { type: 'none' } });
            let ty = qy + 0.3;
            if (s.label) {
                pill(slide, c, s.label, area.x + 0.3, ty, color, 9);
                ty += 0.5;
            }
            const quote = `“${(s.quote ?? '').replace(/^[“"]|[”"]$/g, '')}”`;
            const quoteH = qy + qh - ty - (s.by ? 0.85 : 0.3);
            slide.addText(quote, { x: area.x + 0.3, y: ty, w: leftW - 0.6, h: quoteH, fontFace: t.head, fontSize: fitFont([quote], leftW - 0.6, quoteH, 24, 14, 0, 0.5), color: t.text, valign: 'top', margin: 0 });
            if (s.by) {slide.addText(s.by, { x: area.x + 0.3, y: qy + qh - 0.75, w: leftW - 0.6, h: 0.6, fontFace: t.body, fontSize: 11, color: t.muted, valign: 'top', margin: 0 });}
            slide.addShape(pptx.ShapeType.line, { x: rightX - 0.28, y: top, w: 0, h: bottom - top, line: { color: t.accents[0], width: 2 } });
            const pgap = 0.2;
            const ph = (bottom - top - pgap * (panels.length - 1)) / Math.max(1, panels.length);
            const textPt = Math.min(...panels.map((p) => fitFont([p.text], rightW - 0.5, ph - 0.95, 13, 9, 0)));
            panels.forEach((p, i) => {
                const y = top + i * (ph + pgap);
                const pc = tone(c, p.heading, i);
                slide.addShape(pptx.ShapeType.rect, { x: rightX, y, w: rightW, h: ph, fill: { color: t.surface }, line: t.dark ? { type: 'none' } : { color: t.line, width: 0.75 } });
                slide.addShape(pptx.ShapeType.rect, { x: rightX, y, w: 0.06, h: ph, fill: { color: pc }, line: { type: 'none' } });
                let py = y + 0.15;
                if (p.tag) {
                    pill(slide, c, p.tag, rightX + 0.25, py, pc, 9);
                    py += 0.42;
                }
                slide.addText(p.heading, { x: rightX + 0.25, y: py, w: rightW - 0.5, h: 0.36, fontFace: t.head, fontSize: 15, bold: true, color: t.text, valign: 'top', margin: 0 });
                slide.addText(p.text, { x: rightX + 0.25, y: py + 0.38, w: rightW - 0.5, h: Math.max(0.3, y + ph - py - 0.45), fontFace: t.body, fontSize: textPt, color: t.muted, valign: 'top', margin: 0 });
            });
            break;
        }
        case 'stages': {
            const top = header(slide, c, area, title, s.subtitle);
            const stages = s.stages ?? [];
            const n = Math.max(1, stages.length);
            const colW = area.w / n;
            const textW = Math.min(2 * colW - 0.3, 4.2);
            const lineY = top + (bottom - top) / 2;
            slide.addShape(pptx.ShapeType.line, { x: area.x, y: lineY, w: area.w, h: 0, line: { color: t.accents[0], width: 3 } });
            const half = lineY - top - 0.35;
            const textPt = Math.min(...stages.map((st) => fitFont([st.text], textW, half - 0.95, 14, 10, 0)));
            stages.forEach((st, i) => {
                const cx = area.x + colW * (i + 0.5);
                const above = i % 2 === 0;
                const color = tone(c, st.heading, i);
                slide.addShape(pptx.ShapeType.line, { x: cx, y: above ? lineY - 0.28 : lineY, w: 0, h: 0.28, line: { color: t.accents[0], width: 2.5 } });
                slide.addShape(pptx.ShapeType.ellipse, { x: cx - 0.1, y: lineY - 0.1, w: 0.2, h: 0.2, fill: { color: t.accents[0] }, line: { color: t.bg, width: 2 } });
                const y0 = above ? top + 0.05 : lineY + 0.4;
                if (st.tag) {
                    const w = pillWidth(st.tag, 9);
                    pill(slide, c, st.tag, cx - w / 2, y0, color, 9);
                }
                const hy = y0 + (st.tag ? 0.42 : 0);
                slide.addText(st.heading, { x: cx - textW / 2, y: hy, w: textW, h: 0.4, fontFace: t.head, fontSize: 16, bold: true, color: t.text, align: 'center', valign: 'top', margin: 0 });
                slide.addText(st.text, { x: cx - textW / 2, y: hy + 0.42, w: textW, h: Math.max(0.4, half - (hy - y0) - 0.45), fontFace: t.body, fontSize: textPt, color: t.muted, align: 'center', valign: 'top', margin: 0 });
            });
            break;
        }
        case 'banner': {
            const bandH = 2.35;
            await picture(slide, c, s.image, s.imageNote, s.credit, 0, 0, W, bandH, true);
            const ty = bandH + 0.35;
            if (s.subtitle) {pill(slide, c, s.subtitle, area.x, ty, t.accents[0]!);}
            const titleY = ty + (s.subtitle ? 0.45 : 0);
            slide.addText(title, { x: area.x, y: titleY, w: area.w, h: 0.8, fontFace: t.head, fontSize: fitFont([title], area.w, 0.8, 30, 20, 0, 0.5), color: t.text, valign: 'top', margin: 0 });
            const items = s.cards ?? [];
            const cols = items.length === 4 ? 2 : Math.max(1, items.length);
            const rows = Math.ceil(items.length / cols);
            const gridTop = titleY + 0.95;
            const gap = 0.35;
            const cw = (area.w - gap * (cols - 1)) / cols;
            const rh = (bottom - gridTop - gap * (rows - 1)) / rows;
            const textPt = Math.min(...items.map((k) => fitFont([k.text], cw - 0.6, rh - 0.5, 14, 10, 0)));
            items.forEach((k, i) => {
                const x = area.x + (i % cols) * (cw + gap);
                const y = gridTop + Math.floor(i / cols) * (rh + gap);
                const color = tone(c, k.heading, i);
                slide.addShape(pptx.ShapeType.rect, { x, y, w: 0.36, h: 0.36, fill: { color: t.surface }, line: { color, width: 1 } });
                slide.addText(String(i + 1), { x, y, w: 0.36, h: 0.36, fontFace: t.tag, fontSize: 12, bold: true, color: t.text, align: 'center', valign: 'middle', margin: 0 });
                slide.addText(k.heading, { x: x + 0.55, y: y - 0.02, w: cw - 0.6, h: 0.4, fontFace: t.head, fontSize: 16, color: t.text, valign: 'top', margin: 0 });
                slide.addText(k.text, { x: x + 0.55, y: y + 0.4, w: cw - 0.6, h: Math.max(0.3, rh - 0.45), fontFace: t.body, fontSize: textPt, color: t.muted, valign: 'top', margin: 0 });
            });
            break;
        }
        case 'gallery': {
            const top = header(slide, c, area, title, s.subtitle);
            const items = s.gallery ?? [];
            const gap = 0.35;
            const gw = (area.w - gap * (items.length - 1)) / items.length;
            const ph = Math.min(2.6, (bottom - top) * 0.52);
            const textPt = Math.min(...items.map((g) => fitFont([g.text], gw, bottom - top - ph - 0.75, 14, 10, 0)));
            for (const [i, g] of items.entries()) {
                const x = area.x + i * (gw + gap);
                await picture(slide, c, g.image, g.imageNote, g.credit, x, top, gw, ph);
                slide.addText(g.heading, { x, y: top + ph + 0.3, w: gw, h: 0.45, fontFace: t.head, fontSize: 17, color: tone(c, g.heading, i), margin: 0 });
                slide.addText(g.text, { x, y: top + ph + 0.78, w: gw, h: bottom - top - ph - 0.8, fontFace: t.body, fontSize: textPt, color: t.muted, valign: 'top', margin: 0 });
            }
            break;
        }
        case 'big_number': {
            if (t.stage && !hasPicture(s)) {
                // The number reveal: one huge figure, one line under it, the title as a quiet line above.
                const number = s.number ?? '';
                glow(slide, c, W / 2, 3.35, 7.5, 3.6);
                if (title) {slide.addText(title, { x: 1, y: 0.75, w: W - 2, h: 0.6, fontFace: t.body, fontSize: fitFont([title], W - 2, 0.6, 20, 14, 0), color: t.muted, align: 'center', valign: 'middle', margin: 0 });}
                const numPt = fitFont([number], W - 2, 2.6, 150, 60, 0, 0.62);
                slide.addText(number, { x: 1, y: 1.55, w: W - 2, h: 2.7, fontFace: t.head, fontSize: numPt, color: t.accents[0], bold: true, align: 'center', valign: 'middle', margin: 0 });
                const label = s.label ?? '';
                if (label) {slide.addText(label, { x: 1.5, y: 4.35, w: W - 3, h: 0.9, fontFace: t.head, fontSize: fitFont([label], W - 3, 0.9, 30, 18, 0, 0.55), color: t.text, align: 'center', valign: 'top', margin: 0 });}
                if (s.detail) {slide.addText(s.detail, { x: 2, y: 5.35, w: W - 4, h: 1.0, fontFace: t.body, fontSize: 16, color: t.muted, align: 'center', valign: 'top', margin: 0 });}
                break;
            }
            const top = header(slide, c, area, title, s.subtitle);
            const y = top + 0.2;
            // On one line, in the width there is: "₹27–35 Lakh" at a fixed 88 pt beside a picture wrapped onto the label below.
            const number = s.number ?? '';
            const numPt = fitFont([number], area.w, 1.9, area.panel ? 88 : 110, 40, 0, 0.64);
            const numH = Math.min(1.9, (numPt * 1.22) / 72 + 0.15);
            slide.addText(number, { x: area.x, y, w: area.w, h: numH, fontFace: t.head, fontSize: numPt, color: t.accents[0], valign: 'top', margin: 0 });
            const label = s.label ?? '';
            const labelPt = fitFont([label], area.w, 1.0, 26, 18, 0, 0.55);
            const labelH = textHeight([label], area.w, labelPt, 0, 0.55) + 0.1;
            slide.addText(label, { x: area.x, y: y + numH + 0.05, w: area.w, h: labelH, fontFace: t.head, fontSize: labelPt, color: t.text, valign: 'top', margin: 0 });
            if (s.detail) {slide.addText(s.detail, { x: area.x, y: y + numH + 0.15 + labelH, w: Math.min(10, area.w), h: Math.max(0.6, bottom - y - numH - 0.25 - labelH), fontFace: t.body, fontSize: 16, color: t.muted, valign: 'top', margin: 0 });}
            break;
        }
        case 'chart': {
            const top = header(slide, c, area, title, s.subtitle);
            const ch = s.chart!;
            const type = ch.type === 'line' ? pptx.ChartType.line : ch.type === 'pie' ? pptx.ChartType.pie : ch.type === 'doughnut' ? pptx.ChartType.doughnut : pptx.ChartType.bar;
            const round = ch.type === 'pie' || ch.type === 'doughnut';
            const side = s.kpis?.length ? Math.min(3.8, area.w * 0.3) : 0;
            const chartW = side ? area.w - side - 0.4 : s.takeaway ? area.w * 0.62 : area.w;
            const colors = [...t.accents, t.muted];
            const seen = new Map<string, number>();
            const seriesColors = ch.series.map((ser, i) => {
                const base = entityColor(c.entities, ser.name);
                if (!base) {
                    return colors[i % colors.length]!;
                }
                const k = seen.get(base) ?? 0;
                seen.set(base, k + 1);
                return k === 0 ? base : tint(base, Math.min(0.62, 0.32 + 0.15 * k));
            });
            const line = ch.type === 'line';
            // Rupees in full ("₹20000000" on an axis) read as ₹2.0 Cr: big money is shown in crore or lakh, other money in M or K.
            const top0 = Math.max(...ch.series.flatMap((ser) => ser.values.map(Math.abs)));
            const rupees = /₹|\bRs\.?|INR/i.test(ch.prefix ?? '');
            const [scale, unit] = ch.suffix || !ch.prefix || round ? [1, ''] : rupees ? (top0 >= 1e7 ? [1e7, ' Cr'] : top0 >= 1e5 ? [1e5, ' L'] : [1, '']) : top0 >= 1e9 ? [1e9, ' bn'] : top0 >= 1e6 ? [1e6, ' M'] : top0 >= 1e4 ? [1e3, ' K'] : [1, ''];
            if (scale > 1) {
                ch.series.forEach((ser) => (ser.values = ser.values.map((v) => Math.round((v / scale) * 1000) / 1000)));
                ch.suffix = unit;
            }
            const all = ch.series.flatMap((ser) => ser.values);
            const lo = Math.min(...all);
            const hi = Math.max(...all);
            // Gridlines on round steps (1, 2 or 5 of a power of ten, about six of them), starting on the step under the
            // lowest point when that is well above zero: a ₹1.0-1.9 Cr story drawn from 0 is a flat band.
            const raw = Math.max(hi - lo, Math.abs(hi) * 0.1, 1e-9) / 6;
            const mag = 10 ** Math.floor(Math.log10(raw));
            const major = (raw / mag < 1.5 ? 1 : raw / mag < 3 ? 2 : raw / mag < 7 ? 5 : 10) * mag;
            const floor = line && lo > 0 && lo > (hi - lo) * 0.6 ? Math.max(0, Number((Math.floor((lo - major * 0.01) / major) * major).toFixed(10))) : undefined;
            const places = (v: number) => Math.min(2, (String(Number(v.toFixed(6))).split('.')[1] ?? '').length);
            // "Rs" reads as "Rs 1.5 Cr", "₹" as "₹1.5 Cr".
            const prefix = ch.prefix ? (/[A-Za-z.]$/.test(ch.prefix) ? `${ch.prefix} ` : ch.prefix) : '';
            const format = (d: number) => `"${prefix}"${d ? `0.${'0'.repeat(d)}` : '0'}"${ch.suffix ?? ''}"`;
            const units = !!(ch.prefix || ch.suffix);
            slide.addChart(
                type,
                ch.series.map((ser) => ({ name: ser.name, labels: ch.categories, values: ser.values })),
                {
                    x: area.x,
                    y: top,
                    w: chartW,
                    h: bottom - top - 0.35,
                    barDir: ch.type === 'bar' ? 'bar' : 'col',
                    chartColors: round ? colors.concat(colors).slice(0, ch.categories.length) : seriesColors,
                    // A line chart labelled at every point read as clutter; its figures go beside it as cards.
                    showValue: !round && !(line && (t.analysis || side > 0)),
                    lineSize: 2.5,
                    lineDataSymbol: 'circle',
                    lineDataSymbolSize: 6,
                    showPercent: round,
                    dataLabelColor: round ? 'FFFFFF' : t.text,
                    dataLabelFontSize: 12,
                    dataLabelFontFace: t.body,
                    catAxisLabelColor: t.muted,
                    catAxisLabelFontSize: 12,
                    catAxisLabelFontFace: t.body,
                    valAxisLabelColor: t.muted,
                    valAxisLabelFontSize: 11,
                    ...(floor !== undefined ? { valAxisMinVal: floor, valAxisMajorUnit: major } : {}),
                    ...(units ? { valAxisLabelFormatCode: format(places(major)), dataLabelFormatCode: format(Math.max(0, ...all.map(places))) } : {}),
                    valGridLine: { color: t.line, size: 0.75 },
                    catGridLine: { style: 'none' },
                    catAxisLineShow: false,
                    valAxisLineShow: false,
                    barGapWidthPct: 60,
                    holeSize: 60,
                    showLegend: round || ch.series.length > 1,
                    legendPos: 'b',
                    legendColor: t.muted,
                    legendFontSize: 12,
                    legendFontFace: t.body,
                },
            );
            if (side) {
                kpiStack(slide, c, s.kpis!, area.x + chartW + 0.4, top, side, bottom - top - 0.35);
            } else if (s.takeaway) {
                const x = area.x + chartW + 0.4;
                const w = area.w - chartW - 0.4;
                card(slide, c, x, top + 0.3, w, 3.4, t.accents[0]);
                slide.addText(s.takeaway, { x: x + 0.3, y: top + 0.6, w: w - 0.6, h: 2.9, fontFace: t.head, fontSize: fitFont([s.takeaway], w - 0.6, 2.9, 22, 14, 0), color: t.text, valign: 'top', margin: 0 });
            }
            break;
        }
        case 'kpis': {
            const top = header(slide, c, area, title, s.subtitle);
            const kpis = s.kpis ?? [];
            const cols = kpis.length === 4 ? 2 : Math.max(1, kpis.length);
            const rows = Math.ceil(kpis.length / cols);
            const gap = 0.3;
            const cw = (area.w - gap * (cols - 1)) / cols;
            const ch = Math.min(2.4, (bottom - top - gap * (rows - 1)) / rows);
            kpis.forEach((k, i) => kpiCard(slide, c, k, area.x + (i % cols) * (cw + gap), top + Math.floor(i / cols) * (ch + gap), cw, ch, i));
            break;
        }
        case 'comparison': {
            // The things compared side by side, each column headed in its colour; a total row stands out in that colour.
            const top = header(slide, c, area, title, s.subtitle);
            const given = s.comparison!;
            // A row with a value missing shows "—"; one with a value too many drops the extra.
            const cmp = { ...given, rows: given.rows.map((row) => ({ ...row, values: given.columns.map((_, i) => row.values?.[i] ?? '—') })) };
            const colColors = cmp.columns.map((col, i) => tone(c, col, i));
            const labelW = Math.min(3.4, area.w * 0.3);
            const valueW = (area.w - labelW) / cmp.columns.length;
            const rowH = Math.min(0.75, (bottom - top - 0.75) / Math.max(1, cmp.rows.length));
            const cellPt = Math.min(...cmp.rows.flatMap((row) => [fitFont([row.label], labelW - 0.25, rowH - 0.12, 15, 10, 0), ...row.values.map((v) => fitFont([v], valueW - 0.25, rowH - 0.12, 15, 10, 0))]));
            const rule = (color: string, pt = 0.75) => [{ type: 'none' as const }, { type: 'none' as const }, { type: 'solid' as const, pt, color }, { type: 'none' as const }];
            const headPt = Math.min(15, cellPt + 1);
            const headH = cmp.columns.some((col) => textHeight([col], valueW - 0.3, headPt) > 0.3) ? 0.72 : 0.48;
            const head = [
                { text: '', options: { border: rule(t.bg, 0) } },
                ...cmp.columns.map((col, i) => ({ text: col, options: { fontFace: t.head, fontSize: headPt, bold: true, color: 'FFFFFF', fill: { color: colColors[i]! }, border: rule(colColors[i]!, 0) } })),
            ];
            const body = cmp.rows.map((row) => [
                { text: row.label, options: { fontFace: row.total ? t.head : t.body, fontSize: cellPt, bold: !!row.total, color: row.total ? t.text : t.muted, border: rule(row.total ? t.text : t.line, row.total ? 1.25 : 0.75) } },
                ...cmp.columns.map((_, i) => ({
                    text: row.values[i] ?? '',
                    options: row.total
                        ? { fontFace: t.head, fontSize: cellPt + 1, bold: true, color: colColors[i]!, fill: { color: tint(colColors[i]!, 0.9) }, border: rule(t.text, 1.25) }
                        : { fontFace: t.body, fontSize: cellPt, color: t.text, border: rule(t.line) },
                })),
            ]);
            slide.addTable([head, ...body] as never, { x: area.x, y: top, w: area.w, colW: [labelW, ...cmp.columns.map(() => valueW)], rowH: [headH, ...cmp.rows.map(() => rowH)], valign: 'middle', margin: [3, 10, 3, 10] as never, autoPage: false });
            break;
        }
        case 'bars': {
            // One bar per item on one scale, in the colour of the entity it names (a lighter shade when marked light),
            // its figure at its end, and a dashed line for what to compare against ("Money put in").
            const top = header(slide, c, area, title, s.subtitle);
            const b = s.bars!;
            const side = s.kpis?.length ? Math.min(3.8, area.w * 0.3) : 0;
            const chartW = area.w - (side ? side + 0.4 : 0);
            const labelW = Math.min(2.8, chartW * 0.3);
            const valueW = 1.4;
            const barX = area.x + labelW + 0.2;
            const span = chartW - labelW - 0.2 - valueW;
            const max = Math.max(0, ...b.items.map((it) => it.value), b.reference?.value ?? 0);
            const min = Math.min(0, ...b.items.map((it) => it.value), b.reference?.value ?? 0);
            const range = max - min || 1;
            // Where 0 is: at the left edge, unless a bar is below zero.
            const at0 = barX + (-min / range) * span;
            const xOf = (v: number) => barX + ((v - min) / range) * span;
            const y0 = top + (b.reference ? 0.55 : 0.1);
            const rowH = Math.min(0.9, (bottom - y0 - 0.1) / Math.max(1, b.items.length));
            const barH = rowH * 0.58;
            const labelPt = Math.min(...b.items.map((it) => fitFont([it.label], labelW, barH, 13, 9, 0)));
            b.items.forEach((it, i) => {
                const base = tone(c, it.label, i);
                const color = it.light ? tint(base, 0.55) : base;
                const y = y0 + i * rowH;
                const left = Math.min(at0, xOf(it.value));
                const w = Math.max(0.04, Math.abs(xOf(it.value) - at0));
                slide.addText(it.label, { x: area.x, y, w: labelW, h: barH, fontFace: t.body, fontSize: labelPt, color: t.text, align: 'right', valign: 'middle', margin: 0 });
                slide.addShape(pptx.ShapeType.rect, { x: left, y, w, h: barH, fill: { color }, line: { type: 'none' } });
                slide.addText(it.display ?? String(it.value), { x: Math.max(left + w, at0) + 0.12, y, w: valueW, h: barH, fontFace: t.head, fontSize: 14, color: t.text, valign: 'middle', margin: 0 });
            });
            if (b.reference) {
                const rx = xOf(b.reference.value);
                slide.addShape(pptx.ShapeType.line, { x: rx, y: y0 - 0.12, w: 0, h: b.items.length * rowH, line: { color: t.text, width: 1, dashType: 'dash' } });
                slide.addText(b.reference.label, { x: rx - 1.75, y: y0 - 0.5, w: 3.5, h: 0.3, fontFace: t.body, fontSize: 10, color: t.muted, align: 'center', margin: 0 });
            }
            if (min < 0) {
                slide.addShape(pptx.ShapeType.line, { x: at0, y: y0 - 0.05, w: 0, h: b.items.length * rowH, line: { color: t.muted, width: 0.75 } });
            }
            if (side) {
                kpiStack(slide, c, s.kpis!, area.x + chartW + 0.4, top, side, bottom - top);
            }
            break;
        }
        case 'assumptions': {
            // What the numbers rest on, a row per topic, and the sources in a box beside them.
            const top = header(slide, c, area, title, s.subtitle);
            const rows = s.assumptions ?? [];
            const sources = s.items ?? [];
            const leftW = sources.length ? area.w * 0.64 : area.w;
            const labelW = 1.9;
            const textW = leftW - labelW - 0.2;
            const rowH = (bottom - top) / Math.max(1, rows.length);
            const pt = Math.min(...rows.map((r) => fitFont([r.text], textW, rowH - 0.12, 13, 9, 0)));
            rows.forEach((r, i) => {
                const y = top + i * rowH;
                slide.addText(r.label.toUpperCase(), { x: area.x, y, w: labelW, h: 0.3, fontFace: t.tag, fontSize: 9.5, color: tone(c, r.label, i), bold: true, charSpacing: 1, margin: 0 });
                slide.addText(r.text, { x: area.x + labelW + 0.2, y, w: textW, h: rowH - 0.12, fontFace: t.body, fontSize: pt, color: t.text, valign: 'top', margin: 0 });
                if (i < rows.length - 1) {
                    slide.addShape(pptx.ShapeType.line, { x: area.x, y: y + rowH - 0.06, w: leftW, h: 0, line: { color: t.line, width: 0.75 } });
                }
            });
            if (sources.length) {
                const x = area.x + leftW + 0.35;
                const w = area.w - leftW - 0.35;
                card(slide, c, x, top, w, bottom - top);
                slide.addText('SOURCES', { x: x + 0.25, y: top + 0.2, w: w - 0.5, h: 0.25, fontFace: t.tag, fontSize: 9.5, color: t.muted, bold: true, charSpacing: 1, margin: 0 });
                const sh = bottom - top - 0.7;
                const spt = fitFont(sources, w - 0.6, sh, 11, 8, 0.06);
                slide.addText(sources.map((src) => ({ text: src, options: { bullet: { indent: 10 }, paraSpaceAfter: 4 } })), { x: x + 0.25, y: top + 0.55, w: w - 0.5, h: sh, fontFace: t.body, fontSize: spt, color: t.muted, valign: 'top', margin: 0 });
            }
            break;
        }
        case 'quote': {
            if (t.stage) {
                const q = s.quote ?? '';
                glow(slide, c, W / 2, H / 2 - 0.3, 8, 4);
                slide.addText(`“${q}”`, { x: 1.4, y: 1.3, w: W - 2.8, h: 3.9, fontFace: t.head, fontSize: fitFont([q], W - 2.8, 3.9, 40, 22, 0), color: t.text, align: 'center', valign: 'middle', margin: 0 });
                if (s.by) {slide.addText(s.by, { x: 1, y: 5.4, w: W - 2, h: 0.5, fontFace: t.tag, fontSize: 14, color: t.accents[0], bold: true, charSpacing: 2, align: 'center', margin: 0 });}
                break;
            }
            slide.addText('“', { x: area.x, y: 0.7, w: 2, h: 1.8, fontFace: 'Georgia', fontSize: 140, color: t.accents[0], margin: 0 });
            const q = s.quote ?? '';
            slide.addText(q, { x: area.x + 0.1, y: 2.3, w: area.w - 0.2, h: 3.0, fontFace: t.head, fontSize: fitFont([q], area.w - 0.2, 3.0, 32, 18, 0), color: t.text, valign: 'top', margin: 0 });
            if (s.by) {slide.addText(`— ${s.by}`, { x: area.x + 0.1, y: 5.45, w: area.w - 0.2, h: 0.6, fontFace: t.body, fontSize: 16, color: t.muted, margin: 0 });}
            break;
        }
        case 'image': {
            const top = header(slide, c, area, title, s.subtitle);
            await picture(slide, c, s.image, s.imageNote, s.credit, area.x, top, area.w, bottom - top - (s.caption ? 0.6 : 0.25));
            if (s.caption) {slide.addText(s.caption, { x: area.x, y: bottom - 0.45, w: area.w, h: 0.4, fontFace: t.body, fontSize: 13, color: t.muted, margin: 0 });}
            break;
        }
        case 'takeaways': {
            const top = header(slide, c, area, title, s.subtitle);
            const points = s.points ?? [];
            const rowH = Math.min(1.05, (bottom - top) / Math.max(1, points.length));
            const pt = Math.min(...points.map((p) => fitFont([p], area.w - 1.0, rowH - 0.15, 20, 13, 0)));
            points.forEach((p, i) => {
                const y = top + i * rowH;
                const color = tone(c, p, i);
                slide.addText(String(i + 1).padStart(2, '0'), { x: area.x, y, w: 0.7, h: rowH - 0.1, fontFace: t.head, fontSize: 24, color, valign: 'top', margin: 0 });
                slide.addText(p, { x: area.x + 0.9, y: y + 0.05, w: area.w - 0.9, h: rowH - 0.1, fontFace: t.body, fontSize: pt, color: t.text, valign: 'top', margin: 0 });
            });
            break;
        }
        case 'closing': {
            const w = area.w;
            slide.addText(title, { x: area.x, y: 1.3, w, h: 3.2, fontFace: t.head, fontSize: fitFont([title], w, 3.2, 46, 26, 0, 0.5), color: t.text, valign: 'bottom', margin: 0 });
            if (s.subtitle) {slide.addText(s.subtitle, { x: area.x, y: 4.75, w, h: 0.8, fontFace: t.head, fontSize: 30, color: t.accents[0], margin: 0 });}
            if (s.detail) {slide.addText(s.detail, { x: area.x, y: 5.6, w, h: 0.9, fontFace: t.body, fontSize: 15, color: t.muted, valign: 'top', margin: 0 });}
            break;
        }
        case 'sources': {
            const top = header(slide, c, area, title || 'Sources');
            const items = s.items ?? [];
            const pt = fitFont(items, area.w, bottom - top, 15, 10, 0.08);
            slide.addText(
                // Each source its own paragraph: without breakLine PptxGenJS runs them together into one.
                items.map((it, i) => ({ text: it, options: { paraSpaceAfter: 6, breakLine: i < items.length - 1 } })),
                { x: area.x, y: top, w: area.w, h: bottom - top, fontFace: t.body, fontSize: pt, color: t.muted, valign: 'top', margin: 0 },
            );
            break;
        }
    }
    if (s.callout && s.layout !== 'title' && s.layout !== 'closing') {
        callout(slide, c, area, s.callout);
    }
    if (s.source && s.layout !== 'sources') {
        slide.addText(`Source: ${s.source}`, { x: area.x, y: BOTTOM - 0.02, w: area.w, h: 0.28, fontFace: t.body, fontSize: 9, color: t.muted, margin: 0 });
    }
    if (s.layout !== 'title' && s.layout !== 'closing') {footer(slide, c, area, spec.footer ?? spec.title, n);}
    if (s.notes) {slide.addNotes(s.notes);}
}

/** Builds the deck; returns the file bytes and what had no picture. */
/** A slide that draws nothing, for measuring: every call on it is taken and ignored. */
function blankSlide(): Slide {
    const stub: unknown = new Proxy(function () {}, { get: (_target, key) => (key === 'then' ? undefined : stub), apply: () => stub, set: () => true });
    return stub as Slide;
}

/** What on this slide cannot fit at the smallest size allowed, found by drawing it once on a blank slide. */
async function measure(c: Ctx, spec: DeckSpec, s: SlideSpec, n: number): Promise<string[]> {
    const pptx = new Proxy(c.pptx, { get: (target, key, receiver) => (key === 'addSlide' ? () => blankSlide() : Reflect.get(target, key, receiver)) });
    tooLong = [];
    try {
        await drawSlide({ ...c, pptx, missing: [] }, spec, s, n);
        return tooLong;
    } finally {
        tooLong = undefined;
    }
}

export async function buildDeck(spec: DeckSpec, root: string, deckDir?: string): Promise<{ bytes: Uint8Array; missing: string[]; crowded: string[] }> {
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';
    pptx.title = spec.title;
    pptx.subject = spec.subtitle ?? spec.title;
    const t = THEMES[spec.theme ?? 'workshop'];
    pptx.theme = { headFontFace: t.head, bodyFontFace: t.body };
    const entities = (spec.entities ?? []).slice(0, 4).map((name, i) => ({ keys: entityKeys(name), color: t.accents[i % t.accents.length]! }));
    const c: Ctx = { pptx, t, roots: deckDir && path.resolve(deckDir) !== path.resolve(root) ? [deckDir, root] : [root], missing: [], entities };
    const crowded: string[] = [];
    for (const [i, s] of spec.slides.entries()) {
        let slide = s;
        let long = await measure(c, spec, slide, i + 1);
        // Text that cannot fit beside its picture gets the whole width: what a slide says comes before how it looks.
        if (long.length && hasPicture(slide) && PANEL_LAYOUTS.has(slide.layout)) {
            slide = { ...slide, image: undefined, imageNote: undefined };
            long = await measure(c, spec, slide, i + 1);
        }
        if (long.length) {
            crowded.push(`slide ${i + 1} (${slide.layout}): "${long[0]}…"${long.length > 1 ? ` and ${long.length - 1} more` : ''}`);
        }
        await drawSlide(c, spec, slide, i + 1);
    }
    const out = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer;
    return { bytes: new Uint8Array(out), missing: c.missing, crowded };
}

// ---------------------------------------------------------------- the tool

const STRINGS = { type: 'array', items: { type: 'string' } };
const COLUMN = { type: 'object', properties: { heading: { type: 'string' }, points: STRINGS }, required: ['heading', 'points'] };

export function makeDeckTool(look?: VisualReview): Tool<DeckSpec> {
    return {
        name: 'make_deck',
        description: [
            'Build a PowerPoint deck (.pptx, plus a PDF copy) from an outline, in the style of decks made with Gamma: you write what each slide says, tested layouts make it look designed. Use this for every presentation; never write python-pptx or matplotlib code for slides.',
            `Layouts: title (title, subtitle, label as a small tag, detail as a tagline, image fills the left side), bullets (points, up to ${LIMITS.points}), cards (2-4: heading, text, icon), two_columns (left and right: heading + points, for a comparison), steps (2-6: heading, text, optional label; numbered rows with dividers), timeline (3-6 steps: label such as a year, text), table (columns, rows of cells), matrix (a table whose rows carry a coloured tag: matrix.columns with the tags first, rows of { tag, cells: [{ heading, text }] }; legend chips say what the colours mean), quote_panels (a highlighted quote with label and by, beside 2-4 panels of tag, heading, text: a case study or scenario), stages (3-5 of tag, heading, text along one line, above and below in turn: a framework or loop; callout for its principle), banner (a photo band across the top and 2-4 numbered cards under it), big_number (number, label, detail, source), chart (chart: type bar|column|line|pie|doughnut, categories, series of {name, values}; takeaway or 1-3 kpis beside it; source), kpis (2-4 figure cards: label, value, note), comparison (the things compared as columns, a row per measure: comparison.columns, rows of { label, values, total }), bars (one bar per outcome on one scale: bars.items of { label, value, display, light }, reference { label, value } as a dashed line; 1-3 kpis beside; source), assumptions (what the numbers rest on: assumptions of { label, text }, items as the sources beside them), gallery (2-4: heading, text, image), quote (quote, by), image (image, caption), takeaways (points), closing (title as the closing statement, subtitle such as "Thank you", detail), sources (items).`,
            'Any slide: subtitle is a short tag shown above the title ("WHY IT MATTERS"); image (a file from find_image, with credit) or imageNote fills one side of bullets, cards, steps, timeline, big_number, quote, takeaways and closing slides, edge to edge (imageSide left or right); callout is the one line to remember, in a bar at the bottom ("Final thought: …"); notes are for the speaker.',
            `Icons for cards: ${ICON_NAMES.join(', ')}.`,
            'Themes: workshop (white, blue title slide; default), editorial (dark charcoal, serif titles, copper), terminal (black, mono titles), midnight, ember (dark), ivory, forest, ocean (light), analysis (for numbers, money, comparisons, research: warm paper, navy cover).',
            'For an analysis (a comparison, returns, costs, tax, data): theme "analysis"; entities lists the things compared ("House", "Mutual fund"), and each keeps one colour on every chart, bar, card and column; every title is the finding as a sentence ("At 12%, the fund ends ₹48 lakh ahead"), subtitle the small label above it; footer is a line on every slide ("Illustrative, not investment advice"); compute every figure in code first and only copy figures from that output; no decorative photos; end with an assumptions slide with its sources, and say where the conclusion stops holding.',
            'Two more directions, built differently: theme "signal" (data journalism: a white page, black rules, serif headlines; the first entity in a signal red and the rest in greys, so list first the thing the finding is about) for a report or an analysis read closely; theme "stage" (a keynote: an ink page, the title, sections, big_number and quote slides centred and large with a glow behind them) for a talk, a launch or a pitch, one idea a slide, 6 to 12 words a title.',
            'make_deck is called as a tool, never imported from Python or run from a script. For a long outline, write it as JSON to .freeagentcoder/decks/<name>.json with write_file and call make_deck with path and outline_file. For an analysis, pass figures_file (the model\'s JSON output) and every figure on the slides is checked against it.',
            'Charts and big numbers need real figures with their source; if you have none, use cards or two_columns. It returns the file check and, when available, a review of the rendered slides: fix what it lists by changing the outline and calling make_deck again.',
        ].join(' '),
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'The .pptx to write, e.g. presentations/ai-debate.pptx (its PDF copy is made beside it)' },
                changes: {
                    type: 'array',
                    description: 'With outline_file: what to change, by slide number, instead of editing the file: [{ "slide": 12, "field": "callout", "value": "…" }], a dotted field for a part ("bars.items.1.value", "kpis.0.note"), or field "remove" to drop a slide. make_deck saves the changed outline.',
                    items: { type: 'object', properties: { slide: { type: 'integer' }, field: { type: 'string' }, value: {} }, required: ['slide', 'field'] },
                },
                figures_file: {
                    type: 'string',
                    description: 'Analysis decks: the JSON the model script printed, e.g. .freeagentcoder/scripts/house-vs-fund.json. Every figure on the slides is checked against it.',
                },
                outline_file: {
                    type: 'string',
                    description: 'For a long deck: a JSON file with the whole outline ({ title, theme, entities, footer, slides: [...] }), written first with write_file, e.g. .freeagentcoder/decks/house-vs-fund.json. Fields given here as well take precedence.',
                },
                title: { type: 'string', description: 'The deck title, shown on the title slide and in every footer' },
                subtitle: { type: 'string' },
                theme: { type: 'string', enum: THEME_NAMES },
                entities: { ...STRINGS, description: 'analysis: the things compared, each kept in one colour everywhere ("House", "Mutual fund")' },
                footer: { type: 'string', description: 'A line on every slide in place of the title, e.g. "Illustrative, not investment advice"' },
                slides: {
                    type: 'array',
                    items: {
                        type: 'object',
                        properties: {
                            layout: { type: 'string', enum: [...LAYOUTS] },
                            title: { type: 'string' },
                            subtitle: { type: 'string', description: 'A short tag above the title; on title and closing slides the line under it' },
                            points: STRINGS,
                            left: COLUMN,
                            right: COLUMN,
                            cards: {
                                type: 'array',
                                items: { type: 'object', properties: { heading: { type: 'string' }, text: { type: 'string' }, icon: { type: 'string', description: 'One of the icon names' }, label: { type: 'string' } }, required: ['heading', 'text'] },
                            },
                            steps: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, heading: { type: 'string' }, text: { type: 'string' } }, required: ['text'] } },
                            table: { type: 'object', properties: { columns: STRINGS, rows: { type: 'array', items: STRINGS } }, required: ['columns', 'rows'] },
                            matrix: {
                                type: 'object',
                                properties: {
                                    columns: STRINGS,
                                    rows: { type: 'array', items: { type: 'object', properties: { tag: { type: 'string' }, cells: { type: 'array', items: { type: 'object', properties: { heading: { type: 'string' }, text: { type: 'string' } }, required: ['heading'] } } }, required: ['tag', 'cells'] } },
                                },
                                required: ['columns', 'rows'],
                            },
                            panels: { type: 'array', items: { type: 'object', properties: { tag: { type: 'string' }, heading: { type: 'string' }, text: { type: 'string' } }, required: ['heading', 'text'] } },
                            stages: { type: 'array', items: { type: 'object', properties: { tag: { type: 'string' }, heading: { type: 'string' }, text: { type: 'string' } }, required: ['heading', 'text'] } },
                            legend: { ...STRINGS, description: 'matrix or table: what each row colour stands for' },
                            gallery: {
                                type: 'array',
                                items: {
                                    type: 'object',
                                    properties: { heading: { type: 'string' }, text: { type: 'string' }, image: { type: 'string' }, imageNote: { type: 'string' }, credit: { type: 'string' } },
                                    required: ['heading', 'text'],
                                },
                            },
                            number: { type: 'string', description: 'e.g. "40%" or "1.2 bn"' },
                            label: { type: 'string' },
                            detail: { type: 'string' },
                            chart: {
                                type: 'object',
                                properties: {
                                    type: { type: 'string', enum: ['bar', 'column', 'line', 'pie', 'doughnut'] },
                                    categories: STRINGS,
                                    series: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, values: { type: 'array', items: { type: 'number' } } }, required: ['name', 'values'] } },
                                    prefix: { type: 'string', description: 'Unit before each value, e.g. "₹" or "$"' },
                                    suffix: { type: 'string', description: 'Unit after each value, e.g. " Cr", "%", " M"' },
                                },
                                required: ['type', 'categories', 'series'],
                            },
                            takeaway: { type: 'string' },
                            kpis: {
                                type: 'array',
                                description: 'kpis: 2-4 figure cards; chart and bars: 1-3 beside it',
                                items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'string', description: 'The figure: "₹1.76 Cr", "12.2%"' }, note: { type: 'string' } }, required: ['label', 'value'] },
                            },
                            comparison: {
                                type: 'object',
                                properties: {
                                    columns: { ...STRINGS, description: 'The things compared, e.g. ["House", "Mutual fund"]' },
                                    rows: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, values: STRINGS, total: { type: 'boolean', description: 'The bottom line, shown in each column’s colour' } }, required: ['label', 'values'] } },
                                },
                                required: ['columns', 'rows'],
                            },
                            bars: {
                                type: 'object',
                                properties: {
                                    items: {
                                        type: 'array',
                                        items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'number' }, display: { type: 'string', description: 'The figure shown at the bar’s end, e.g. "₹1.76 Cr"' }, light: { type: 'boolean', description: 'A paler bar, e.g. the after-tax or weak case' } }, required: ['label', 'value'] },
                                    },
                                    reference: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'number' } }, required: ['label', 'value'], description: 'A dashed line to compare with, e.g. the money put in' },
                                },
                                required: ['items'],
                            },
                            assumptions: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, text: { type: 'string' } }, required: ['label', 'text'] } },
                            source: { type: 'string', description: 'Where the figures come from (required for chart, bars and big_number)' },
                            quote: { type: 'string' },
                            by: { type: 'string' },
                            image: { type: 'string', description: 'A picture file in the project, e.g. one saved by find_image' },
                            imageNote: { type: 'string', description: 'What the picture should show, when there is no file yet' },
                            imageSide: { type: 'string', enum: ['left', 'right'] },
                            credit: { type: 'string' },
                            caption: { type: 'string' },
                            callout: { type: 'string', description: 'The one line to remember, shown in a bar at the bottom' },
                            items: STRINGS,
                            notes: { type: 'string', description: 'Speaker notes' },
                        },
                        required: ['layout'],
                    },
                },
            },
            required: ['path'],
        },
        kind: 'write',
        normalize: (args) => repairDeck(args),
        label: (a, ws) =>
            `Build ${displayPath(ws, ws.resolve(a.path.replace(/\.pdf$/i, '.pptx')))}${a.slides?.length ? ` (${a.slides.length} slides)` : a.outline_file ? ' from its outline' : ''}${a.changes?.length ? `, ${a.changes.length} change${a.changes.length === 1 ? '' : 's'}` : ''}`,
        paths: (a, ws) => [ws.resolve(a.path)],
        async prepare(args, ctx) {
            if (args.outline_file) {
                const at = ctx.workspace.resolve(args.outline_file);
                const text = await readFile(at, 'utf8').catch(() => undefined);
                if (text === undefined) {return toolError(`Not built: ${args.outline_file} was not found. Write the outline there with write_file first, or pass slides directly.`);}
                const read = parseLoose(text);
                if (!isObj(read.value) && !Array.isArray(read.value)) {return toolError(`Not built: ${args.outline_file} is not a readable outline (${read.error ?? 'not a JSON object'}). Fix the file and call make_deck again.`);}
                const fromFile: Loose = Array.isArray(read.value) ? { slides: read.value } : read.value;
                const keep = new Set(['outline_file', 'changes', 'figures_file', 'path']);
                const given = Object.fromEntries(Object.entries(args).filter(([key, v]) => v !== undefined && !keep.has(key) && !(key === 'slides' && !(v as unknown[]).length)));
                const outline = repairDeck({ ...fromFile, ...given });
                // Slide numbers in what make_deck reports are those of the repaired outline, so that is what the file holds.
                const problems: string[] = [];
                for (const change of args.changes ?? []) {
                    const wrong = Array.isArray(outline.slides) ? applyChange(outline.slides as unknown[], change) : 'the outline has no slides';
                    if (wrong) {problems.push(wrong);}
                }
                const saved = repairDeck(outline);
                await writeFile(at, JSON.stringify(Object.fromEntries(Object.entries(saved).filter(([key]) => !keep.has(key) || key === 'path')), null, 1), 'utf8');
                if (problems.length) {return toolError(`Not built: ${[...new Set(problems)].join('; ')}. Nothing else was changed; send the changes again with the right fields.`);}
                args = { ...(saved as unknown as DeckSpec), path: args.path, figures_file: args.figures_file, outline_file: args.outline_file };
            } else if (args.changes?.length) {
                return toolError('Not built: changes apply to an outline file. Pass outline_file with them, or send the corrected slides.');
            }
            if (!args.title) {return toolError('Not built: give the deck a title (or put one in the outline file).');}
            if (!Array.isArray(args.slides)) {return toolError('Not built: give slides as an array of slide objects, or write the outline to a JSON file and pass outline_file.');}
            const file = ctx.workspace.resolve(args.path.endsWith('.pptx') ? args.path : `${args.path}.pptx`);
            const { errors, advice } = deckProblems(args);
            if (errors.length) {
                return toolError(
                    `Not built. ${args.outline_file ? `Call make_deck again with the same path and outline_file, and changes for only these, by slide number (never edit or rewrite ${args.outline_file} yourself)` : 'Fix the outline and call make_deck again (it is a tool you call, never a Python module; for a long outline write it to a JSON file and pass outline_file)'}:\n${errors.map((e) => `- ${e}`).join('\n')}`,
                );
            }
            return {
                run: async () => {
                    const shown = displayPath(ctx.workspace, file);
                    const { bytes, missing, crowded } = await buildDeck(args, ctx.workspace.root, path.dirname(file));
                    await mkdir(path.dirname(file), { recursive: true });
                    await writeFile(file, bytes);
                    const lines = [`Built ${shown}: ${args.slides.length} slides (${args.slides.map((s) => s.layout).join(', ')}).`];
                    if (crowded.length) {
                        lines.push(
                            `Text that does not fit, even at the smallest size, so it runs into what is below it: ${crowded.join('; ')}. Shorten those texts, use fewer items, or split the slide into two, then call make_deck again. The deck is not finished while this is listed.`,
                        );
                    }
                    if (args.theme === 'analysis' && args.figures_file) {
                        const raw = await readFile(ctx.workspace.resolve(args.figures_file), 'utf8').catch(() => undefined);
                        const output = raw === undefined ? undefined : parseLoose(raw).value;
                        if (output === undefined) {
                            lines.push(`Figures not checked: ${args.figures_file} could not be read as JSON. Save the model's output there (python model.py > ${args.figures_file}).`);
                        } else {
                            const loose = unbackedFigures(args, output);
                            const list = loose.slice(0, 12).map((f) => `slide ${f.slide} "${f.text}"`).join(', ');
                            // Asked to fix once per deck: after that a note, so a few figures can never keep a task rebuilding.
                            if (loose.length && !reportedFigures.has(file)) {
                                reportedFigures.set(file, list);
                                lines.push(
                                    `Figures on the slides that the model's output does not contain: ${list}${loose.length > 12 ? ` and ${loose.length - 12} more` : ''}. A figure copied or rounded by hand is the usual slip (a weak case given the base case's number, a winner turned round). Look each up in the model's deck section and call make_deck once more with changes for just those, by slide number; do not read or rewrite the outline.`,
                                );
                            } else if (loose.length) {
                                lines.push(`Still not in the model's output: ${list}. If each is right, keep it and say in your summary how it was worked out; the deck is done.`);
                            } else {
                                reportedFigures.delete(file);
                                lines.push(`Figures: every figure on the slides is in ${args.figures_file}.`);
                            }
                        }
                    }
                    const report = checkPptx(bytes);
                    lines.push(report.problems.length ? `File check:\n${report.problems.map((p) => `- ${p}`).join('\n')}` : 'File check: no layout problems.');
                    const rendered = await renderToPdf(file, ctx.signal);
                    if ('error' in rendered) {
                        lines.push(`No PDF copy: ${rendered.error}`);
                    } else {
                        const pdf = file.replace(/\.pptx$/i, '.pdf');
                        if (path.resolve(rendered.pdf) !== path.resolve(pdf)) {
                            await copyFile(rendered.pdf, pdf);
                        }
                        lines.push(`PDF copy: ${displayPath(ctx.workspace, pdf)} (exported with ${rendered.via}).`);
                        const clashes = await textClashes(new Uint8Array(await readFile(pdf))).catch(() => [] as string[]);
                        if (clashes.length) {
                            lines.push(`Text printed over other text on the rendered slides:\n${clashes.map((c) => `- ${c}`).join('\n')}\nShorten those texts or split the slide, then call make_deck again. The deck is not finished while this is listed.`);
                        }
                        if (look) {
                            let review: string | undefined;
                            let why = 'no Gemini key is set';
                            try {
                                review = await look(new Uint8Array(await readFile(pdf)), path.basename(file), ctx.signal);
                            } catch (e) {
                                why = e instanceof Error ? e.message : String(e);
                            }
                            lines.push(
                                review?.trim()
                                    ? `How it looks, slide by slide:\n${review.trim()}`
                                    : `Not looked at visually: ${why}. Say so to the user; the file check above still ran.`,
                            );
                        }
                    }
                    if (missing.length) {
                        lines.push(`Slides still needing a picture (labelled frames drawn): ${missing.join('; ')}. Try find_image, or tell the user which slides need one.`);
                    }
                    if (advice.length) {
                        lines.push(`Worth improving:\n${advice.map((a) => `- ${a}`).join('\n')}`);
                    }
                    lines.push('To change anything, edit the outline and call make_deck again; never edit the .pptx by hand.');
                    return { content: lines.join('\n\n'), summary: `${args.slides.length} slides` };
                },
            };
        },
    };
}
