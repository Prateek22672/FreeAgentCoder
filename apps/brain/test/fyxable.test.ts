import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LOOK_SCRIPT } from '../lib/look';
import { framed, pageColours, palettes, setColours, setWords, staticPage, wordRuns } from '../lib/staticPage';
import { TEMPLATES } from '../lib/templates';
import { smallTalk } from '../lib/webFyx';

const file = (path: string) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');
const words = (html: string) => wordRuns(html).map((run) => html.slice(run.start, run.end).trim());

describe('a plain page in Fyxable', () => {
    it('is the page to show only when nothing has to be started', () => {
        expect(staticPage({ 'index.html': '', 'about.html': '' })).toBe('index.html');
        expect(staticPage({ 'site/deep/a.html': '', 'site/b.html': '' })).toBe('site/b.html');
        expect(staticPage({ 'index.html': '', 'package.json': '{}' })).toBeUndefined();
        expect(staticPage({ 'main.py': '' })).toBeUndefined();
    });

    it('finds the words, and not what only looks like words', () => {
        const html = '<title>No</title><style>a{b:c}</style><!-- no --><p title="a > b">One <b>two</b></p><script>if (a < b) "no"</script><h1>Three</h1>';
        expect(words(html)).toEqual(['One', 'two', 'Three']);
    });

    it('changes one stretch of words and leaves every other letter of the page alone', () => {
        const html = '<h1> Coffee </h1><p>Coffee</p>';
        expect(setWords(html, 0, 'Books')).toBe('<h1> Books </h1><p>Coffee</p>');
        expect(setWords(html, 1, '  Tea &  <b>cake</b> ')).toBe('<h1> Coffee </h1><p>Tea &amp; &lt;b&gt;cake&lt;/b&gt;</p>');
        expect(setWords(html, 9, 'x')).toBe(html);
        expect(setWords(html, 0, '   ')).toBe(html);
    });

    it.each(TEMPLATES.map((t) => t.id))('%s: its words and colours can be changed, and the frame adds nothing to the file', (id) => {
        const html = file(`public/templates/${id}.html`);
        const count = wordRuns(html).length;
        // The habit tracker draws most of itself with code, so it has only a handful.
        expect(count).toBeGreaterThan(3);
        const changed = setWords(html, 3, 'Something else');
        expect(wordRuns(changed)).toHaveLength(count);
        expect(words(changed)[3]).toBe('Something else');
        const colours = pageColours(html);
        for (const choice of palettes(colours)) expect(pageColours(setColours(html, choice))).toEqual(choice);
        expect(setColours(html, colours).toLowerCase()).toBe(html.toLowerCase());
        const shown = framed({ 'index.html': html }, 'index.html', 'say()');
        expect(shown.match(/<!--w\d+-->/g)).toHaveLength(count);
        expect(html).not.toMatch(/<!--w\d+-->/);
    });
});

describe('small talk', () => {
    it.each(['hi', 'Hello!', 'hey there', 'test', 'thanks a lot', 'ok', '...', 'how are you?'])('%s costs no request', (text) => expect(smallTalk(text)).toBeTruthy());
    it.each(['a page that says hi', 'make it blue', 'help page for my shop', 'test app for students', 'no, make the button bigger', 'todo'])('%s is a real request', (text) => expect(smallTalk(text)).toBeUndefined());
});

describe('the colours of Fyxable', () => {
    const css = file('app/fyxable/fyxable.css').replace(/\r/g, '');
    const names = (rule: string) => {
        const body = css.slice(css.indexOf(`\n${rule} {`) + 1);
        return Object.fromEntries([...body.slice(0, body.indexOf('}')).matchAll(/(--[\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]));
    };
    const light = (hex: string) => {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contrast = (a: string, b: string) => {
        const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
        return (x! + 0.05) / (y! + 0.05);
    };
    const dark = names('.fyxable');
    const white = { ...dark, ...names("[data-fz='light'] .fyxable") };

    it('are dark unless light was chosen', () => {
        expect(light(dark['--bg']!)).toBeLessThan(0.05);
        expect(light(white['--bg']!)).toBeGreaterThan(0.85);
        const run = (saved: string | null) => {
            const document = { documentElement: { dataset: {} as Record<string, string> } };
            new Function('localStorage', 'document', LOOK_SCRIPT)({ getItem: () => saved }, document);
            return document.documentElement.dataset.fz;
        };
        expect([run(null), run('dark'), run('light')]).toEqual([undefined, undefined, 'light']);
    });

    it.each([['dark', dark], ['light', white]] as const)('%s: every kind of text can be read on what it stands on', (_, c) => {
        const pairs = [
            ...['--bg', '--panel'].flatMap((on) => ['--text', '--muted', '--faint', '--accent', '--bad', '--ok'].map((ink) => [ink, on])),
            ['--text', '--you'], ['--text', '--panel-2'], ['--muted', '--hole'], ['--text', '--raised'],
            ['--button-fg', '--button'], ['--button-fg', '--button-hover'], ['--on-fg', '--on'], ['--wrong-fg', '--wrong'], ['--accent-fg', '--accent'],
        ] as [string, string][];
        const weak = pairs.map(([ink, on]) => [ink, on, Math.round(contrast(c[ink as keyof typeof c]!, c[on as keyof typeof c]!) * 10) / 10] as const).filter(([, , n]) => n < 4.5);
        expect(weak).toEqual([]);
    });
});
