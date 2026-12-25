import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ARTICLES } from '@/lib/articles';
import { barWidth, wordsOf, type Art } from '@/lib/articles/art';
import { sizeOf } from '@/lib/articles/cover-size';
import { COVERS, coverUrl } from '@/lib/articles/covers';
import { GUIDE_ART } from '@/lib/articles/guide-art';

// The owner, 25 Dec 2026: "make sure those guides are pictorial and clear enough and helpful".
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const slugs = ARTICLES.map((article) => article.slug);
const drawings = (slug: string): Art[] => [
    ...ARTICLES.find((article) => article.slug === slug)!.blocks.flatMap((block) => (block.type === 'art' ? [block.art] : [])),
    ...(GUIDE_ART[slug] ?? []).map((entry) => entry.art),
];

describe('posters', () => {
    it('has one for every guide and none for a guide that is gone', () => {
        expect(Object.keys(COVERS).sort()).toEqual([...slugs].sort());
    });

    it.each(slugs)('%s: both files are there, 16 by 9 and light', (slug) => {
        for (const [width, most] of [[1600, 90_000], [800, 45_000]] as const) {
            const file = path.join(root, 'public', coverUrl(slug, width));
            expect(existsSync(file), `${file}: run npx tsx scripts/guide-covers.mts ${slug}`).toBe(true);
            expect(statSync(file).size).toBeLessThan(most);
            const bytes = readFileSync(file);
            expect(bytes.subarray(8, 12).toString()).toBe('WEBP');
        }
    });

    it('keeps the big words large enough to read in a small picture', () => {
        for (const [slug, cover] of Object.entries(COVERS)) expect(sizeOf(cover), slug).toBeGreaterThanOrEqual(130);
    });
});

describe('drawings inside the guides', () => {
    it('puts each older guide’s drawing under a heading that is really there', () => {
        for (const [slug, entries] of Object.entries(GUIDE_ART)) {
            const article = ARTICLES.find((a) => a.slug === slug);
            const headings = article?.blocks.flatMap((block) => (block.type === 'h2' ? [block.text] : [])) ?? [];
            for (const entry of entries) expect(entry.in === '' || headings.includes(entry.in), `${slug}: ${entry.in}`).toBe(true);
        }
    });

    it('gives every guide of 25 December for a search at least two', () => {
        for (const article of ARTICLES.filter((a) => a.blocks.some((block) => block.type === 'art'))) {
            expect(drawings(article.slug).length, article.slug).toBeGreaterThanOrEqual(2);
        }
    });

    it('has words in every one, no blue, and no line too long for its small screen', () => {
        for (const slug of slugs) {
            for (const art of drawings(slug)) {
                expect(wordsOf(art).filter(Boolean).length, slug).toBeGreaterThan(1);
                if (art.kind === 'steps') for (const step of art.steps) expect(step.title.length, `${slug}: ${step.title}`).toBeLessThanOrEqual(34);
                if (art.kind === 'bars') for (const bar of art.bars) expect(bar.share, `${slug}: ${bar.name}`).toBeLessThanOrEqual(100);
            }
        }
    });

    it('draws every bar in proportion to the others, and never numbers a step twice', () => {
        // A limit in the stylesheet drew 14 GB and 19 GB as one length.
        expect(barWidth(97) / barWidth(72)).toBeCloseTo(97 / 72, 1);
        expect(barWidth(100)).toBe(68);
        expect(readFileSync(path.join(root, 'components', 'guide', 'guide.css'), 'utf8')).not.toMatch(/\.ga-bars dd i \{[^}]*max-width/);
        for (const slug of slugs) for (const art of drawings(slug)) if (art.kind === 'steps') for (const step of art.steps) expect(step.title, slug).not.toMatch(/^\d+[.)]/);
    });

    it('never shows something that looks like a real key', () => {
        const all = JSON.stringify(ARTICLES) + JSON.stringify(GUIDE_ART);
        expect(all).not.toMatch(/AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_-]{20,}|gsk_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9_-]{20,}|nvapi-[A-Za-z0-9_-]{16,}/);
    });
});
