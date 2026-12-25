import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ARTICLES } from '@/lib/articles';
import { GUIDE_ART } from '@/lib/articles/guide-art';
import { BUILD, DEMO, GUIDE_PICTURES, PICTURES, POSTERS, pictureUrl, type PictureName, type Video } from '@/lib/media';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const media = (file: string) => path.join(publicDir, 'media', file);

/** The width and height written in a WebP, JPEG or MP4 file itself. */
function sizeOf(file: string): { width: number; height: number } {
    const b = readFileSync(file);
    if (b.toString('latin1', 8, 12) === 'WEBP') {
        const kind = b.toString('latin1', 12, 16);
        if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
        if (kind === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
        const bits = b.readUInt32LE(21);
        return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
        for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) {
            const marker = b[i + 1]!;
            // The start of the picture's data, in any of JPEG's ways of storing it (all but the three that are tables).
            if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
        }
    }
    // A video keeps its size in the last eight bytes of each track's header; a track without a picture says 0.
    for (let i = b.indexOf('tkhd'); i > 0; i = b.indexOf('tkhd', i + 4)) {
        const end = i - 4 + b.readUInt32BE(i - 4);
        const size = { width: b.readUInt32BE(end - 8) >>> 16, height: b.readUInt32BE(end - 4) >>> 16 };
        if (size.width) return size;
    }
    throw new Error(`no size in ${file}`);
}

const kb = (file: string) => statSync(media(file)).size / 1024;

describe('the pictures', () => {
    it.each(Object.keys(PICTURES) as PictureName[])('%s is there in both sizes, and light', (name) => {
        expect(sizeOf(path.join(publicDir, pictureUrl(name)))).toEqual({ width: 1600, height: 1000 });
        expect(sizeOf(path.join(publicDir, pictureUrl(name, 800)))).toEqual({ width: 800, height: 500 });
        expect(kb(`${PICTURES[name].file}-1600.webp`)).toBeLessThan(200);
    });

    it('describes every picture in words that name what is in it', () => {
        const all = [...Object.values(PICTURES), ...POSTERS];
        for (const { alt } of all) {
            expect(alt.length).toBeGreaterThan(40);
            expect(alt.length).toBeLessThanOrEqual(190);
            expect(alt).not.toMatch(/^(image|picture|screenshot) of/i);
        }
        expect(new Set(all.map((p) => p.alt)).size).toBe(all.length);
    });

    it('has a poster to download and a small one to show', () => {
        for (const { file } of POSTERS) {
            expect(sizeOf(media(`${file}.jpg`))).toEqual({ width: 1920, height: 1200 });
            expect(sizeOf(media(`${file}-800.webp`))).toEqual({ width: 800, height: 500 });
        }
    });
});

describe('the videos', () => {
    const videos: [string, Video][] = [
        ['demo', DEMO],
        ['build', BUILD],
    ];

    it.each(videos)('%s: the files are there, at the size the page says', (_name, video) => {
        const { width, height } = video;
        expect(sizeOf(media(video.file))).toEqual({ width, height });
        for (const still of [video.poster, video.thumbnail]) {
            const size = sizeOf(media(still));
            expect(size.width / size.height).toBeCloseTo(width / height, 1);
        }
        // Someone on a phone's data pays for this.
        expect(kb(video.file)).toBeLessThan(6000);
    });

    it('cuts the demo for a phone', () => {
        const { file, poster, width, height } = DEMO.phone;
        expect(sizeOf(media(file))).toEqual({ width, height });
        expect(sizeOf(media(poster)).width / sizeOf(media(poster)).height).toBeCloseTo(width / height, 2);
    });

    it('starts at the first chapter, and ends after the last', () => {
        const at = DEMO.chapters.map((c) => c.at);
        expect(at[0]).toBe(0);
        expect([...at].sort((a, b) => a - b)).toEqual(at);
        expect(at.at(-1)!).toBeLessThan(DEMO.seconds);
    });
});

describe('pictures in the guides', () => {
    it('gives every guide a picture: photos of the product, or drawings between its paragraphs', () => {
        const slugs = ARTICLES.map((a) => a.slug);
        expect(Object.keys(GUIDE_PICTURES).filter((slug) => !slugs.includes(slug))).toEqual([]);
        const bare = ARTICLES.filter((a) => !GUIDE_PICTURES[a.slug]?.length && !GUIDE_ART[a.slug]?.length && !a.blocks.some((b) => b.type === 'art'));
        expect(bare.map((a) => a.slug)).toEqual([]);
    });

    it.each(ARTICLES.map((a) => [a.slug, a] as const))('%s: each picture belongs to a heading that is there', (slug, article) => {
        const headings = article.blocks.flatMap((block) => (block.type === 'h2' ? [block.text] : []));
        for (const { in: heading } of GUIDE_PICTURES[slug] ?? []) expect(headings).toContain(heading);
    });
});
