import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { pageColours } from '../lib/staticPage';
import { TEMPLATES } from '../lib/templates';

const folder = path.join(__dirname, '../public/templates');

describe('the finished designs', () => {
    it('has a page and a picture for each one, and lists every page there is', () => {
        for (const { id } of TEMPLATES) {
            expect(existsSync(path.join(folder, `${id}.html`)), `${id}.html`).toBe(true);
            expect(existsSync(path.join(folder, `${id}.webp`)), `${id}.webp`).toBe(true);
        }
        const pages = readdirSync(folder).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5));
        expect(pages.sort()).toEqual(TEMPLATES.map((t) => t.id).sort());
    });

    it('has a note for every marked spot, and its colours where the palettes can reach them', () => {
        for (const { id, notes } of TEMPLATES) {
            const html = readFileSync(path.join(folder, `${id}.html`), 'utf8');
            const spots = [...new Set([...html.matchAll(/data-n="(\d)"/g)].map((m) => Number(m[1])))].sort();
            expect(spots, id).toEqual(notes.map((_, i) => i + 1));
            expect(pageColours(html), id).toHaveLength(5);
        }
    });

    it('is one file each, that asks nothing from anywhere but the fonts', () => {
        for (const { id } of TEMPLATES) {
            const html = readFileSync(path.join(folder, `${id}.html`), 'utf8');
            const outside = [...html.matchAll(/(?:src|href)="(https?:\/\/[^"/]+)/g)].map((m) => m[1]).filter((host) => !/^https:\/\/fonts\.(googleapis|gstatic)\.com$/.test(host!));
            expect(outside, id).toEqual([]);
        }
    });
});
