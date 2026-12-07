import { describe, expect, it } from 'vitest';
import { buildOfOffer, cleanList, offerOfBuild, productLines, sizeText, type Offer } from '../lib/publicBuilds';

const RELEASES = 'https://github.com/Prateek22672/FreeAgentCoder-Codeloft/releases/download/';
const row = (over: Partial<Offer> = {}) => ({ id: 'fyx-0.8.0', product: 'fyx', version: '0.8.0', channel: 'beta', note: 'New stack', at: 100, bytes: 1048576, url: `${RELEASES}fyx-0.8.0/Fyx-Setup-0.8.0.exe`, ...over });

describe('the list of published builds', () => {
    it('takes what is right', () => {
        expect(cleanList([row()], RELEASES)).toHaveLength(1);
        expect(cleanList([row({ channel: 'weird' as never })], RELEASES)[0]!.channel).toBe('beta');
    });

    it('never offers a file from anywhere but our own releases', () => {
        expect(cleanList([row({ url: 'https://evil.example/Fyx.exe' })], RELEASES)).toEqual([]);
        expect(cleanList([row({ url: 'https://github.com/someone/else/releases/download/x/Fyx.exe' })], RELEASES)).toEqual([]);
    });

    it('leaves out what is broken, and survives anything', () => {
        expect(cleanList([row({ version: 'latest' }), row({ product: 'other' as never }), row({ id: '../../x' }), null, 7], RELEASES)).toEqual([]);
        expect(cleanList('nope', RELEASES)).toEqual([]);
        expect(cleanList(undefined, RELEASES)).toEqual([]);
    });
});

describe('Latest and Old', () => {
    const offer = (product: 'extension' | 'fyx', version: string, at = 1): Offer => ({ id: `${product}-${version}`, product, version, channel: 'beta', note: '', at, bytes: 0, url: 'u' });

    it('the highest version of each product is Latest, the others are Old, newest first', () => {
        const lines = productLines([offer('fyx', '0.8.0'), offer('extension', '0.6.8'), offer('fyx', '0.8.1'), offer('fyx', '0.7.9')]);
        expect(lines.map((l) => l.product)).toEqual(['extension', 'fyx']);
        expect(lines[1]!.latest.version).toBe('0.8.1');
        expect(lines[1]!.older.map((o) => o.version)).toEqual(['0.8.0', '0.7.9']);
        expect(lines[0]!.older).toEqual([]);
    });

    it('0.10.0 is newer than 0.9.0', () => {
        expect(productLines([offer('fyx', '0.9.0'), offer('fyx', '0.10.0')])[0]!.latest.version).toBe('0.10.0');
    });

    it('two builds of one version: the newer one is Latest', () => {
        const lines = productLines([offer('extension', '0.6.8', 1), { ...offer('extension', '0.6.8', 2), id: 'second' }]);
        expect(lines[0]!.latest.id).toBe('second');
    });

    it('with nothing published there is nothing to show', () => {
        expect(productLines([])).toEqual([]);
    });
});

describe('uploads and the published list are one thing to a tester', () => {
    it('an upload becomes an offer, and an offer a line in the record', () => {
        const fromUpload = offerOfBuild({ id: 'a', version: '0.6.8', channel: 'alpha', note: 'n', path: 'p', bytes: 5, at: 9 });
        expect(fromUpload).toMatchObject({ product: 'extension', url: '', version: '0.6.8' });
        expect(buildOfOffer({ ...fromUpload, url: 'u' })).toMatchObject({ id: 'a', path: '', version: '0.6.8' });
    });

    it('says sizes in plain numbers', () => {
        expect(sizeText(1_900_000)).toBe('1.8 MB');
        expect(sizeText(144_182_601)).toBe('138 MB');
        expect(sizeText(0)).toBe('');
    });
});

describe('Windows and Mac', () => {
    const fyx = (version: string, mac?: 'arm64' | 'x64'): Offer => ({ id: `fyx-${version}-${mac ?? 'win'}`, product: 'fyx', version, channel: 'beta', note: '', at: 1, bytes: 1, url: 'https://x', ...(mac ? { platform: 'mac' as const, arch: mac } : {}) });

    it('each computer has its own download, with its own Latest', () => {
        const lines = productLines([fyx('0.8.12'), fyx('0.8.12', 'arm64'), fyx('0.8.12', 'x64'), fyx('0.8.11', 'arm64')]);
        expect(lines.map((l) => l.name)).toEqual(['Fyx for Windows', 'Fyx for Mac, Apple chip', 'Fyx for Mac, Intel']);
        expect(lines[1]!.latest.version).toBe('0.8.12');
        expect(lines[1]!.older.map((o) => o.version)).toEqual(['0.8.11']);
        expect(lines[0]!.older).toEqual([]);
    });

    it('a Windows build from before the Mac ones stays Windows', () => {
        const [line] = productLines([fyx('0.8.1')]);
        expect(line!.name).toBe('Fyx for Windows');
        expect(line!.mac).toBe(false);
    });

    it('the list keeps which Mac a file is for, and nothing else it does not know', () => {
        const [offer] = cleanList([{ id: 'fyx-mac-1', product: 'fyx', platform: 'mac', arch: 'x64', version: '0.8.12', url: `${RELEASES}a/Fyx.dmg`, at: 1, bytes: 1, channel: 'beta', note: '' }], RELEASES);
        expect(offer!.platform).toBe('mac');
        expect(offer!.arch).toBe('x64');
        const [plain] = cleanList([{ id: 'fyx-1', product: 'fyx', platform: 'amiga', version: '0.8.12', url: `${RELEASES}a/Fyx.exe`, at: 1, bytes: 1, channel: 'beta', note: '' }], RELEASES);
        expect(plain!.platform).toBeUndefined();
    });
});

describe('Fyx for Linux (30 Nov 2026)', () => {
    it('keeps a Linux build apart from Windows, as its own download', async () => {
        const { cleanList } = await import('../lib/publicBuilds');
        const base = 'https://github.com/Prateek22672/FreeAgentCoder-Codeloft/releases/download/';
        const rows = cleanList(
            [
                { id: 'fyx-0.8.65', product: 'fyx', version: '0.8.65', url: `${base}fyx-0.8.65/Fyx-Setup-0.8.65.exe` },
                { id: 'fyx-linux-0.8.65-x64-1', product: 'fyx', platform: 'linux', arch: 'x64', version: '0.8.65', url: `${base}fyx-linux-0.8.65-x64-1/Fyx-0.8.65-linux-x86_64.AppImage` },
            ],
            base,
        );
        expect(rows.map((r) => r.platform ?? 'windows')).toEqual(['windows', 'linux']);
    });
});
