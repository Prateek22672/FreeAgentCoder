'use strict';

/**
 * The Microsoft Store tiles (build/appx), made from Fyx's icon source: node scripts/store-tiles.js
 *
 * build/icon.svg is the one source (a white rounded tile with an orange F). The small icons (store logo, the 44 px app
 * icon and its target sizes) are that icon itself. The larger tiles (150, wide, large, splash) are the orange F alone on
 * a transparent ground, because the manifest's background (white, store/electron-builder.store.js) fills the tile: a
 * rounded white square on top of it would show its corners. Before anything is written, a 256 px drawing is compared
 * with build/icon.png, so the tiles can never drift from the real icon (run scripts/make-icon.js first if it says so).
 *
 * Only scale-qualified files are made (scale-100 to scale-400, and target sizes for the small app icon), which is what
 * electron-builder looks for to build resources.pri; it then picks the right size for each screen.
 */

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const ROOT = path.join(__dirname, '..');
const ICON = path.join(ROOT, 'build', 'icon.png');
const SVG = fs.readFileSync(path.join(ROOT, 'build', 'icon.svg'), 'utf8');
const OUT = path.join(ROOT, 'build', 'appx');
const SCALES = [100, 125, 150, 200, 400];
/** The F's own shapes (inside the icon's scaled group), and the height of the F in the icon's own units. */
const GLYPH = SVG.match(/<g id="f"[^>]*>([\s\S]*?)<\/g>/)[1];
const GLYPH_COLOUR = SVG.match(/<g id="f"[^>]*fill="([^"]+)"/)[1];
const GLYPH_HEIGHT = 40;
const GLYPH_CENTRE = [59.5, 60];

/**
 * Each tile: its size at 100%, whether it is the whole icon (small) or the F alone (large), and for the F how much of
 * the tile's height it takes.
 */
const TILES = [
    { name: 'StoreLogo', w: 50, h: 50, whole: true },
    { name: 'Square44x44Logo', w: 44, h: 44, whole: true },
    { name: 'Square150x150Logo', w: 150, h: 150, mark: 0.5 },
    { name: 'Wide310x150Logo', w: 310, h: 150, mark: 0.5 },
    { name: 'LargeTile', w: 310, h: 310, mark: 0.5 },
    { name: 'SplashScreen', w: 620, h: 300, mark: 0.4 },
];
/** The app list and taskbar ask for these exact sizes of the small icon, plated and unplated. */
const TARGET_SIZES = [16, 24, 32, 48, 256];

const wholeSvg = (px) => Buffer.from(SVG.replace('width="120" height="120"', `width="${px}" height="${px}"`));

/** The F alone, centred on a transparent w x h tile, `markPx` tall. */
function glyphSvg(w, h, markPx) {
    const k = markPx / GLYPH_HEIGHT;
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g transform="translate(${w / 2} ${h / 2}) scale(${k}) translate(${-GLYPH_CENTRE[0]} ${-GLYPH_CENTRE[1]})" fill="${GLYPH_COLOUR}">${GLYPH}</g></svg>`);
}

const toPng = (svg) => sharp(svg).png({ compressionLevel: 9 }).toBuffer();

async function main() {
    // The drawing must match the real icon before any tile is made from it.
    const real = await sharp(ICON).resize(256, 256).ensureAlpha().raw().toBuffer();
    const drawn = await sharp(wholeSvg(256)).ensureAlpha().raw().toBuffer();
    let diff = 0;
    for (let i = 0; i < drawn.length; i++) {
        diff += Math.abs(drawn[i] - real[i]);
    }
    const mean = diff / drawn.length;
    if (mean > 4) {
        throw new Error(`build/icon.png does not match build/icon.svg (mean difference ${mean.toFixed(2)} of 255). Run node scripts/make-icon.js.`);
    }
    fs.mkdirSync(OUT, { recursive: true });
    const made = [];
    const save = async (name, w, h, svg) => {
        fs.writeFileSync(path.join(OUT, name), await toPng(svg));
        made.push(`${name} ${w}x${h}`);
    };
    for (const t of TILES) {
        for (const s of SCALES) {
            const w = Math.round((t.w * s) / 100);
            const h = Math.round((t.h * s) / 100);
            await save(`${t.name}.scale-${s}.png`, w, h, t.whole ? wholeSvg(w) : glyphSvg(w, h, Math.round(h * t.mark)));
        }
    }
    for (const size of TARGET_SIZES) {
        await save(`Square44x44Logo.targetsize-${size}.png`, size, size, wholeSvg(size));
        await save(`Square44x44Logo.targetsize-${size}_altform-unplated.png`, size, size, wholeSvg(size));
    }
    console.log(`Drawn icon matches icon.png (mean difference ${mean.toFixed(2)} of 255).`);
    console.log(`${made.length} tiles in ${path.relative(ROOT, OUT)}:\n  ${made.join('\n  ')}`);
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
