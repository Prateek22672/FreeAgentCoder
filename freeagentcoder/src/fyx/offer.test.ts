import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

const { fyxState, mayOffer, offerText } = await import('./offer');

const DAY = 24 * 60 * 60 * 1000;
const ready = { url: 'ms-windows-store://pdp/?ProductId=9NFYX', platform: 'win32', installed: false, clicked: false, offers: {}, notNow: 0, now: 100 * DAY };

describe('whether Fyx is on this computer', () => {
    const now = 1_800_000_000_000;
    function folders() {
        const top = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-state-'));
        const dir = path.join(top, 'companion');
        const appData = path.join(top, 'appdata');
        fs.mkdirSync(dir);
        fs.mkdirSync(appData);
        return { top, dir, appData };
    }
    const place = (top: string, ...parts: string[]) => {
        const file = path.join(top, ...parts);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, '');
        return file;
    };

    it('its data left behind after an uninstall is not Fyx', () => {
        const { dir, appData } = folders();
        fs.writeFileSync(path.join(dir, 'fyx-usage.json'), JSON.stringify({ exe: path.join(appData, 'Programs', 'fyx-desktop', 'Fyx.exe') }));
        fs.writeFileSync(path.join(dir, 'link.key'), 'x');
        expect(fyxState(dir, now, appData)).toMatchObject({ installed: false, running: false });
    });

    it('installed where its installer puts it, even before it has ever run', () => {
        const { dir, appData } = folders();
        place(appData, 'Programs', 'fyx-desktop', 'Fyx.exe');
        expect(fyxState(dir, now, appData)).toMatchObject({ installed: true, running: false });
    });

    it('installed somewhere else, where it said it lives', () => {
        const { top, dir, appData } = folders();
        const exe = place(top, 'Store', 'Fyx.exe');
        fs.writeFileSync(path.join(dir, 'fyx-usage.json'), JSON.stringify({ exe }));
        expect(fyxState(dir, now, appData).installed).toBe(true);
    });

    it('the pill, where its portable copy unpacks itself, is not the installed app (22 Nov: "Installed, not running")', () => {
        const { dir, appData } = folders();
        // A long random name, as the portable copy gives its folder (never a real one: a running pill lives there).
        const unpacked = path.join(os.tmpdir(), `FacTest${Math.random().toString(36).slice(2).replace(/[^a-z0-9]/gi, '')}${Date.now()}`);
        const exe = place(unpacked, 'Fyx.exe');
        try {
            fs.writeFileSync(path.join(dir, 'fyx-usage.json'), JSON.stringify({ exe }));
            expect(fyxState(dir, now, appData).installed).toBe(false);
        } finally {
            fs.rmSync(unpacked, { recursive: true, force: true });
        }
    });

    it('running counts only while its heartbeat is fresh', () => {
        const { dir, appData } = folders();
        fs.writeFileSync(path.join(dir, 'fyx-alive'), String(now - 30_000));
        expect(fyxState(dir, now, appData)).toMatchObject({ installed: true, running: true });
        fs.writeFileSync(path.join(dir, 'fyx-alive'), String(now - 120_000));
        expect(fyxState(dir, now, appData)).toMatchObject({ installed: false, running: false });
    });

    it('a network path or anything odd in the file is never looked at', () => {
        const { dir, appData } = folders();
        for (const exe of ['\\\\server\\share\\Fyx.exe', 'Fyx.exe', 42, path.join(dir, 'fyx-usage.json')]) {
            fs.writeFileSync(path.join(dir, 'fyx-usage.json'), JSON.stringify({ exe }));
            expect(fyxState(dir, now, appData).installed).toBe(false);
        }
    });
});

describe('"Add Fyx to your desktop", offered at a moment it would have helped', () => {
    it('each moment brings it once', () => {
        expect(mayOffer('browser', ready)).toBe(true);
        expect(mayOffer('browser', { ...ready, offers: { browser: 10 * DAY } })).toBe(false);
    });

    it('never twice within three days, whatever the moment', () => {
        expect(mayOffer('away', { ...ready, offers: { browser: ready.now - DAY } })).toBe(false);
        expect(mayOffer('away', { ...ready, offers: { browser: ready.now - 3 * DAY } })).toBe(true);
    });

    it('two "Not now"s, or one click, and it is never offered again', () => {
        expect(mayOffer('away', { ...ready, notNow: 2 })).toBe(false);
        expect(mayOffer('away', { ...ready, clicked: true })).toBe(false);
    });

    it('not before Fyx has a store page, not where it runs, not off Windows', () => {
        expect(mayOffer('away', { ...ready, url: '' })).toBe(false);
        expect(mayOffer('away', { ...ready, installed: true })).toBe(false);
        expect(mayOffer('away', { ...ready, platform: 'darwin' })).toBe(false);
    });

    it('says what Fyx would have done just then', () => {
        expect(offerText('away', 4 * 60_000)).toMatch(/that took 4 minutes\. Next time I can show you how it's going/);
        expect(offerText('browser')).toMatch(/^Checking it in the browser\? If something looks wrong there, press Ctrl\+Alt\+S/);
        expect(offerText('screenshot')).toMatch(/skip the screenshot/);
        expect(offerText('tasks')).toMatch(/^Want me on your desktop too\?/);
    });

    it('offers the pill to try first, with nothing to install, even before Fyx has a store page (the owner, 22 Nov)', () => {
        expect(mayOffer('tasks', { ...ready, url: '', pill: true })).toBe(true);
        expect(mayOffer('tasks', { ...ready, url: '', pill: false })).toBe(false);
        // Never on a Mac (no pill there yet), never where Fyx is installed, still at most once in three days.
        expect(mayOffer('tasks', { ...ready, pill: true, platform: 'darwin' })).toBe(false);
        expect(mayOffer('tasks', { ...ready, pill: true, installed: true })).toBe(false);
        expect(mayOffer('tasks', { ...ready, pill: true, offers: { browser: ready.now - DAY } })).toBe(false);
        expect(offerText('tasks', 0, true)).toBe(
            "That's done. Fyx, made for FreeAgentCoder developers: it shows how a task is going over any app and takes your OK right there. Try it beside VS Code: nothing to install, and it closes when VS Code does.",
        );
        expect(offerText('away', 3 * 60_000, true)).toMatch(/^While you were in another app, that took 3 minutes\. Fyx, made/);
        // "Beta" is said on Fyx's card only (the owner, 22 Nov).
        expect(offerText('tasks', 0, true)).not.toMatch(/beta/i);
    });
});

describe('Fyx for every desktop (30 Nov 2026: Macs were sent the Windows installer)', () => {
    it('gives a Mac the .dmg for its chip, Linux the AppImage, and Windows its installer', async () => {
        const { fyxDownloadFor, fyxOs } = await import('./offer');
        const url = 'https://github.com/x/y/releases/download/fyx-updates/Fyx-Setup.exe';
        expect(fyxDownloadFor('darwin', 'arm64', url)).toBe('https://github.com/x/y/releases/download/fyx-updates/Fyx-mac-arm64.dmg');
        expect(fyxDownloadFor('darwin', 'x64', url)).toBe('https://github.com/x/y/releases/download/fyx-updates/Fyx-mac-x64.dmg');
        expect(fyxDownloadFor('linux', 'x64', url)).toBe('https://github.com/x/y/releases/download/fyx-updates/Fyx-linux-x64.AppImage');
        expect(fyxDownloadFor('win32', 'x64', url)).toBe(url);
        expect([fyxOs('darwin'), fyxOs('linux'), fyxOs('win32')]).toEqual(['mac', 'linux', 'win']);
    });
});
