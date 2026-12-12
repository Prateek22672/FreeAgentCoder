'use strict';

/**
 * The app icon, drawn from its one source (build/icon.svg): node scripts/make-icon.js
 * Writes build/icon.png (512 px, transparent corners). electron-builder makes the Windows .ico from it.
 * Also writes build/icon-mac.png (1024 px): drawn crisp from the SVG, never stretched from the 512 one, with the room a Mac
 * icon is given (the tile is 824 of 1024 px, centred) and the soft shadow under it, so it sits in the Dock the size of the
 * other apps' icons instead of looking a third too big (12 Dec 2026, the Mac tester).
 * Then run node scripts/store-tiles.js for the Store tiles.
 */

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const ROOT = path.join(__dirname, '..');
const SVG = path.join(ROOT, 'build', 'icon.svg');
const OUT = path.join(ROOT, 'build', 'icon.png');
const OUT_MAC = path.join(ROOT, 'build', 'icon-mac.png');

/** Apple's icon grid: a 1024 canvas, the tile 824 square in the middle, 100 px of room all round for its shadow. */
const MAC_CANVAS = 1024;
const MAC_TILE = 824;
const MAC_ROOM = (MAC_CANVAS - MAC_TILE) / 2;

/** The tile's own corner radius (rx 28 of 120), scaled to the Mac tile, for the shadow to follow it. */
const MAC_RADIUS = Math.round((28 / 120) * MAC_TILE);

/** The shadow Apple's own icons carry: a little lower than the tile, soft, 28% black. */
const shadowSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" width="${MAC_CANVAS}" height="${MAC_CANVAS}">
  <defs><filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter></defs>
  <rect x="${MAC_ROOM}" y="${MAC_ROOM + 12}" width="${MAC_TILE}" height="${MAC_TILE}" rx="${MAC_RADIUS}" fill="#000" fill-opacity=".28" filter="url(#b)"/>
</svg>`;

async function macIcon(svg) {
    const tile = await sharp(Buffer.from(svg.replace('width="120" height="120"', `width="${MAC_TILE}" height="${MAC_TILE}"`))).png().toBuffer();
    const shadow = await sharp(Buffer.from(shadowSvg())).png().toBuffer();
    return sharp({ create: { width: MAC_CANVAS, height: MAC_CANVAS, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite([{ input: shadow, left: 0, top: 0 }, { input: tile, left: MAC_ROOM, top: MAC_ROOM }])
        .png({ compressionLevel: 9 })
        .toBuffer();
}

async function main() {
    const svg = fs.readFileSync(SVG, 'utf8');
    fs.writeFileSync(OUT, await sharp(Buffer.from(svg.replace('width="120" height="120"', 'width="512" height="512"'))).png({ compressionLevel: 9 }).toBuffer());
    console.log(`${path.relative(ROOT, OUT)} 512x512 drawn from ${path.relative(ROOT, SVG)}`);
    fs.writeFileSync(OUT_MAC, await macIcon(svg));
    console.log(`${path.relative(ROOT, OUT_MAC)} ${MAC_CANVAS}x${MAC_CANVAS}, tile ${MAC_TILE}, drawn from ${path.relative(ROOT, SVG)}`);
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
