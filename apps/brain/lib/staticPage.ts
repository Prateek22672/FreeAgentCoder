/**
 * A page that is only files: no package.json, nothing to build or start. It is shown straight from its source, and its
 * words and colours can be changed here, without a model. Everything in this file works on the text of the page, so what is
 * kept, downloaded and sent to the agent is always the plain page itself.
 */

/** The page to show when a project is only files, or undefined when it needs a runtime. */
export function staticPage(files: Record<string, string>): string | undefined {
    if ('package.json' in files) return undefined;
    if ('index.html' in files) return 'index.html';
    const pages = Object.keys(files).filter((path) => path.endsWith('.html'));
    return pages.sort((a, b) => a.split('/').length - b.split('/').length)[0];
}

/* ── Words ── */

export interface Run {
    start: number;
    end: number;
}

/** Their text is not words on the page. */
const NOT_WORDS = /^(script|style|title|textarea|option|noscript|template)$/i;

/** Every stretch of words in the page, in order: the text between two tags that is not only space. */
export function wordRuns(html: string): Run[] {
    const runs: Run[] = [];
    const tag = /<\/?([a-zA-Z][\w-]*)(?:"[^"]*"|'[^']*'|[^'">])*>/y;
    let at = 0;
    while (at < html.length) {
        const open = html.indexOf('<', at);
        const end = open < 0 ? html.length : open;
        if (html.slice(at, end).trim()) runs.push({ start: at, end });
        if (open < 0) break;
        if (html.startsWith('<!--', open)) {
            const close = html.indexOf('-->', open + 4);
            at = close < 0 ? html.length : close + 3;
            continue;
        }
        if (html[open + 1] === '!') {
            const close = html.indexOf('>', open);
            at = close < 0 ? html.length : close + 1;
            continue;
        }
        tag.lastIndex = open;
        const found = tag.exec(html);
        if (!found) {
            at = open + 1;
            continue;
        }
        at = tag.lastIndex;
        if (found[0][1] !== '/' && !found[0].endsWith('/>') && NOT_WORDS.test(found[1]!)) {
            const close = html.toLowerCase().indexOf(`</${found[1]!.toLowerCase()}`, at);
            at = close < 0 ? html.length : close;
        }
    }
    return runs;
}

const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The page with one stretch of words changed. The space around the words stays as it was. */
export function setWords(html: string, index: number, text: string): string {
    const run = wordRuns(html)[index];
    const words = text.replace(/\s+/g, ' ').trim();
    if (!run || !words) return html;
    const old = html.slice(run.start, run.end);
    return html.slice(0, run.start) + /^\s*/.exec(old)![0] + escapeText(words) + /\s*$/.exec(old)![0] + html.slice(run.end);
}

/* ── Colours ── */

const COLOUR = /(--c([1-9])\s*:\s*)(#[0-9a-f]{6})\b/gi;

/** The page's own colours, --c1 to --c5, when it keeps them that way. */
export function pageColours(html: string): string[] {
    const found: string[] = [];
    for (const [, , n, hex] of html.matchAll(COLOUR)) found[Number(n) - 1] ??= hex!.toLowerCase();
    return found.length >= 3 && !found.includes(undefined as never) ? found : [];
}

export function setColours(html: string, colours: string[]): string {
    return html.replace(COLOUR, (all, name: string, n: string) => (colours[Number(n) - 1] ? name + colours[Number(n) - 1] : all));
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** A colour as lightness, strength and hue, the way an eye judges them (OKLCH). */
function toLch(hex: string): [number, number, number] {
    const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
}

function toHex(L: number, C: number, h: number): string {
    // A screen cannot show every strength at every lightness: take the strongest one it can.
    for (let c = C; ; c -= 0.004) {
        const [A, B] = [Math.max(0, c) * Math.cos(h), Math.max(0, c) * Math.sin(h)];
        const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
        const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
        const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
        const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
        if (c <= 0 || rgb.every((v) => v >= -0.0005 && v <= 1.0005)) return `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, toGamma(Math.min(1, Math.max(0, v))))) * 255).toString(16).padStart(2, '0')).join('')}`;
    }
}

/**
 * Other palettes for the same page: every hue turned by the same amount, and one with hardly any colour. Lightness stays, so
 * whatever could be read before can be read after.
 */
export function palettes(colours: string[]): string[][] {
    const turned = [55, 125, 195, 265].map((degrees) =>
        colours.map((hex) => {
            const [L, C, h] = toLch(hex);
            return C < 0.012 ? hex : toHex(L, C, h + (degrees * Math.PI) / 180);
        }),
    );
    const quiet = colours.map((hex) => {
        const [L, C, h] = toLch(hex);
        return toHex(L, C * 0.1, h);
    });
    return [colours, ...turned, quiet];
}

/* ── Showing it ── */

/** Stylesheets and scripts of the project itself, put into the page: a page shown from its source has no folder to load them from. */
function withOwnFiles(html: string, page: string, files: Record<string, string>): string {
    const folder = page.includes('/') ? page.slice(0, page.lastIndexOf('/') + 1) : '';
    const own = (href: string) => files[folder + href.replace(/^\.?\//, '')] ?? files[href.replace(/^\.?\//, '')];
    return html
        .replace(/<link\b[^>]*?href=["']([^"']+)["'][^>]*>/gi, (all, href: string) => {
            const css = /stylesheet/i.test(all) ? own(href) : undefined;
            return css === undefined ? all : `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`;
        })
        .replace(/<script\b([^>]*?)\ssrc=["']([^"']+)["']([^>]*)><\/script>/gi, (all, before: string, src: string, after: string) => {
            const js = own(src);
            return js === undefined ? all : `<script${before}${after}>${js.replace(/<\/script/gi, '<\\/script')}</script>`;
        });
}

/**
 * The page as it goes into its frame: each stretch of words has its number in a comment before it (a comment changes nothing
 * a stylesheet can see), and the small script that talks to the workbench comes last. The page's own code cannot reach the
 * workbench: the frame has no origin of its own.
 */
export function framed(files: Record<string, string>, page: string, script: string): string {
    const html = files[page] ?? '';
    let marked = '';
    let at = 0;
    wordRuns(html).forEach((run, i) => {
        marked += `${html.slice(at, run.start)}<!--w${i}-->`;
        at = run.start;
    });
    marked = withOwnFiles(marked + html.slice(at), page, files);
    const tag = `<script>${script}</script>`;
    const end = marked.toLowerCase().lastIndexOf('</body>');
    return end < 0 ? marked + tag : marked.slice(0, end) + tag + marked.slice(end);
}
