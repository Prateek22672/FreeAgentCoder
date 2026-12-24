/**
 * Builds public/media: the site's pictures, videos and logo files, small enough to load quickly.
 *
 *   node scripts/media.mjs <folder>        everything it finds a source for
 *   node scripts/media.mjs <folder> plan   only the names given
 *
 * The folder holds the sources:
 *   wide/<scene>.png   the extension's own panel (freeagentcoder/scripts/gallery/make.mjs --look wide)
 *   real/<page>.png    pictures of this site's own pages, 1420 wide, put in a browser window here
 *   frames/f0000.png…  the demo's frames (freeagentcoder/scripts/gallery/intro.mjs, KEEP_FRAMES=1)
 *   demo/f0000.png…    the frames of the site's own film of it (the same script with --look site)
 *   demo.mp4, build.mp4  the videos
 * The names, sizes and descriptions the site uses are in lib/media.ts; test/media.test.ts checks the two agree.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';

const [from, ...only] = process.argv.slice(2);
if (!from) throw new Error('Give the folder with the sources.');
const src = path.resolve(from);
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..', '..');
const out = path.resolve(here, '..', 'public', 'media');
const work = mkdtempSync(path.join(tmpdir(), 'fac-media-'));
mkdirSync(out, { recursive: true });
const wanted = (name) => !only.length || only.includes(name);

const chrome = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
].find((p) => existsSync(p));

const MARK = 'M3 3h13v4H7v9H3zM21 21H8v-4h9V8h4zM10 10h4v4h-4z';

/** Draws a page of HTML with a browser. `clear` keeps the parts it does not paint see-through. */
function draw(name, html, width, height, clear = false) {
    const page = path.join(work, `${name}.html`);
    const png = path.join(work, `${name}.png`);
    writeFileSync(page, html);
    execFileSync(
        chrome,
        ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--allow-file-access-from-files', '--virtual-time-budget=2000', `--window-size=${width},${height}`, ...(clear ? ['--default-background-color=00000000'] : []), `--screenshot=${png}`, pathToFileURL(page).href],
        { stdio: 'ignore' },
    );
    return png;
}

/** A picture of one of our pages in a browser window, on the same colour field as the extension's pictures. */
const browserWindow = (picture, address, [base, a, b, c]) => `<!doctype html><meta charset="utf-8"><style>
html, body { margin: 0; width: 1600px; height: 1000px; overflow: hidden; }
body { position: relative; background: linear-gradient(112deg, ${base}); font-family: "Segoe UI", system-ui, sans-serif; }
.aura { position: absolute; inset: -240px; filter: blur(100px) saturate(1.1); }
.aura i { position: absolute; border-radius: 50%; }
.aura i:nth-child(1) { left: -4%; top: 4%; width: 58%; height: 70%; background: radial-gradient(closest-side, ${a}, transparent); }
.aura i:nth-child(2) { left: 38%; top: -8%; width: 52%; height: 64%; background: radial-gradient(closest-side, ${b}, transparent); }
.aura i:nth-child(3) { left: 64%; top: 4%; width: 54%; height: 76%; background: radial-gradient(closest-side, ${c}, transparent); }
.win { position: absolute; left: 90px; top: 76px; width: 1420px; height: 970px; border-radius: 16px 16px 0 0; overflow: hidden; background: #0b0b0d; box-shadow: 0 0 0 1px rgba(0,0,0,.5), 0 0 0 9px rgba(255,255,255,.16), 0 50px 130px rgba(48,8,64,.5); }
.bar { height: 46px; display: flex; align-items: center; gap: 9px; padding: 0 20px; background: #1f1f22; }
.bar i { width: 13px; height: 13px; border-radius: 50%; background: #4a4a4e; }
.bar span { margin: 0 auto; transform: translateX(-28px); padding: 5px 60px; border-radius: 8px; background: #2c2c30; color: #c9c9ce; font-size: 15px; }
img { display: block; width: 1420px; }
</style><div class="aura"><i></i><i></i><i></i></div><div class="win"><div class="bar"><i></i><i></i><i></i><span>${address}</span></div><img src="${pathToFileURL(picture).href}"></div>`;

const EMBER = ['#ff6b2e 0%, #f5546a 30%, #d34fcf 58%, #8a49ea 82%, #6c40e3 100%', '#ff8a3d', '#f07ad8', '#6a38e8'];
const DUSK = ['#f2586e 0%, #cc4cc4 30%, #8146e6 60%, #4e40d8 84%, #3b37b8 100%', '#ff7867', '#b46cf0', '#4a3ae0'];
const SUNRISE = ['#ff7424 0%, #ff5c47 28%, #f04e7c 56%, #cf55c6 80%, #9c58e4 100%', '#ff8f3a', '#ff7fb4', '#b658e6'];

const wide = (scene) => () => path.join(src, 'wide', `${scene}.png`);
const real = (page, address, colours) => () => draw(page, browserWindow(path.join(src, 'real', `${page}.png`), address, colours), 1600, 1000);
/** A moment of the demo, by its second (30 frames each). */
const frame = (second, film = 'frames') => () => path.join(src, film, `f${String(Math.round(second * 30)).padStart(4, '0')}.png`);

/** The file each picture becomes: its name says what is in it, because image search reads it. */
const PICTURES = {
    plan: ['ai-coding-agent-plan-in-vs-code', wide('hero')],
    start: ['get-started-free-ai-agent-vs-code', wide('get-started')],
    finished: ['ai-agent-finished-task-files-changed', wide('verified')],
    approve: ['ai-agent-asks-before-running-a-command', wide('away')],
    keys: ['free-ai-api-keys-in-vs-code', wide('free-keys')],
    providers: ['which-ai-api-providers-are-free', wide('free-providers')],
    keyGemini: ['add-free-gemini-api-key-in-vs-code', wide('key-gemini')],
    keyNvidia: ['add-free-nvidia-nim-api-key-in-vs-code', wide('key-nvidia')],
    keyOpenrouter: ['add-openrouter-free-models-key-in-vs-code', wide('key-openrouter')],
    learns: ['ai-agent-learns-from-corrections', wide('learns')],
    privacy: ['what-the-ai-agent-sends-and-keeps', wide('crocs-security')],
    edit: ['ai-agent-editing-code-in-vs-code', frame(10.3)],
    tests: ['ai-agent-running-tests-in-vs-code', frame(14.8)],
    done: ['ai-agent-done-with-undo-in-vs-code', frame(18)],
    repo: ['github-repo-analyzer-overview', real('c-overview', 'freeagentcoder.com', EMBER)],
    layers: ['codebase-architecture-layers', real('c-layers', 'freeagentcoder.com', DUSK)],
    impact: ['code-change-impact-analysis', real('c-impact', 'freeagentcoder.com', SUNRISE)],
    fyxable: ['fyxable-free-ai-app-builder', real('c-fyxable', 'freeagentcoder.com/fyxable', DUSK)],
};
const done = [];
const save = async (file, image) => {
    const { size } = await image.toFile(path.join(out, file));
    done.push([file, size]);
};

await Promise.all(
    Object.entries(PICTURES)
        .filter(([name]) => wanted(name))
        .map(async ([, [file, source]]) => {
            const picture = source();
            await Promise.all([1600, 800].map((width) => save(`${file}-${width}.webp`, sharp(picture).resize({ width, height: width * 0.625 }).webp({ quality: 80, smartSubsample: true }))));
        }),
);

// The store's own pictures, to pass on: a plain JPEG opens everywhere.
if (wanted('posters')) {
    for (const [scene, file] of [
        ['hero', 'plans-edits-runs-tests'],
        ['get-started', 'install-open-ask'],
        ['verified', 'finished-only-when-it-works'],
        ['free-keys', 'four-free-providers'],
        ['crocs-security', 'your-code-your-keys'],
        ['learns', 'correct-it-once'],
    ]) {
        const poster = sharp(path.join(repo, 'freeagentcoder', 'media', 'gallery', `${scene}.png`));
        await save(`freeagentcoder-${file}.jpg`, poster.clone().jpeg({ quality: 88, mozjpeg: true }));
        await save(`freeagentcoder-${file}-800.webp`, poster.clone().resize({ width: 800 }).webp({ quality: 80, smartSubsample: true }));
    }
}

if (wanted('logo')) {
    const svg = (fill) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="${fill}" fill-rule="evenodd" d="${MARK}"/></svg>\n`;
    writeFileSync(path.join(out, 'freeagentcoder-logo.svg'), svg('#d97757'));
    writeFileSync(path.join(out, 'freeagentcoder-logo-white.svg'), svg('#ffffff'));
    // The icon people know from the Marketplace: the white mark on its orange tile.
    const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#d97757"/><path fill="#fff" fill-rule="evenodd" transform="translate(106 106) scale(12.5)" d="${MARK}"/></svg>`;
    await save('freeagentcoder-icon-512.png', sharp(Buffer.from(icon)).resize(512).png());
    const font = readFileSync(path.join(repo, 'freeagentcoder', 'src', 'webview', 'app', 'fonts', 'switzer', 'Switzer-Variable.woff2')).toString('base64');
    for (const [shade, ink] of [['dark', '#16110f'], ['light', '#ffffff']]) {
        const html = `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:S;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900}html,body{margin:0;background:transparent}div{display:flex;align-items:center;gap:44px;height:260px;padding:0 40px;width:max-content;font:560 150px S;letter-spacing:-.035em;color:${ink}}</style><div><svg viewBox="0 0 24 24" width="180" height="180"><path fill="#d97757" fill-rule="evenodd" d="${MARK}"/></svg>FreeAgentCoder</div>`;
        await save(`freeagentcoder-wordmark-${shade}.png`, sharp(draw(`word-${shade}`, html, 1500, 260, true)).trim().extend({ top: 24, bottom: 24, left: 24, right: 24, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9 }));
    }
}

/** Silent, and starts before it has all arrived. */
function video(source, name, sizes) {
    for (const [cut, suffix, crf] of sizes) {
        const file = `${name}${suffix}.mp4`;
        execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(src, source), '-an', '-vf', `${cut},format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-tune', 'animation', '-g', '60', '-movflags', '+faststart', '-map_metadata', '-1', path.join(out, file)], { stdio: 'inherit' });
        done.push([file, readFileSync(path.join(out, file)).length]);
    }
}
/** On a phone the whole window is too small to read, so phones get the chat panel and the edge of the code. */
const PHONE = { left: 20, top: 0, width: 960, height: 1200 };
const PHONE_CUT = `crop=${PHONE.width}:${PHONE.height}:${PHONE.left}:${PHONE.top}`;
if (wanted('demo')) {
    video('demo.mp4', 'freeagentcoder-demo', [['scale=1920:1200:flags=lanczos', '', 23], [PHONE_CUT, '-phone', 24]]);
    // The first frame, so the picture turns into the video without a jump; and the last, which shows the whole task done.
    await save('freeagentcoder-demo-poster.webp', sharp(frame(0, 'demo')()).resize({ width: 1600 }).webp({ quality: 80, smartSubsample: true }));
    await save('freeagentcoder-demo-phone-poster.webp', sharp(frame(0, 'demo')()).resize({ width: 1920 }).extract(PHONE).webp({ quality: 80, smartSubsample: true }));
    await save('freeagentcoder-demo-thumbnail.jpg', sharp(frame(18.5, 'demo')()).resize({ width: 1280 }).jpeg({ quality: 86, mozjpeg: true }));
}
if (wanted('build')) {
    video('build.mp4', 'freeagentcoder-build-an-app', [['scale=720:1280:flags=lanczos', '', 25]]);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '16.2', '-i', path.join(src, 'build.mp4'), '-frames:v', '1', path.join(work, 'build.png')], { stdio: 'inherit' });
    await save('freeagentcoder-build-an-app-thumbnail.jpg', sharp(path.join(work, 'build.png')).resize({ width: 720 }).jpeg({ quality: 86, mozjpeg: true }));
}

for (const [file, size] of done.sort()) console.log(`${String(Math.round(size / 1024) || size?.toString()).padStart(6)} KB  ${file}`);
