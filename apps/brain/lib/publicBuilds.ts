import type { Build } from '@/lib/testing';
import { isBuildChannel, type BuildChannel } from '@/lib/testRules';
import { compareVersions } from '@/lib/versionCharts';

/**
 * Builds for testers that arrive by themselves. Publishing a version (desktop/fyx/scripts/publish-update.js) puts its
 * file on the public repository's releases and adds a line to builds.json, which this reads. So nothing is uploaded by
 * hand, nothing here needs a key, and a 137 MB installer fits, which private storage's 50 MB limit would not allow.
 *
 * The newest of each product is what testers are told is Latest; everything before it is Old, and stays on the list.
 */
export type Product = 'extension' | 'fyx';

export interface Offer {
    id: string;
    product: Product;
    version: string;
    channel: BuildChannel;
    note: string;
    at: number;
    bytes: number;
    /** Where the file is. Empty for one uploaded in the admin, which gets a fresh signed link when it is pressed. */
    url: string;
    /** A Mac or a Linux build says so: anything else runs on Windows, or everywhere for the extension. */
    platform?: 'mac' | 'linux';
    arch?: 'arm64' | 'x64';
}

export interface ProductLine {
    product: Product;
    /** Which download this is: each has its own Latest and Old. */
    key: string;
    name: string;
    worksOn: string;
    mac: boolean;
    /** A Linux download (30 Nov 2026): its own install steps. */
    linux?: boolean;
    latest: Offer;
    older: Offer[];
}

const RELEASES = 'https://github.com/Prateek22672/FreeAgentCoder-Codeloft/releases/download/';
const LIST_URL = process.env.PUBLIC_BUILDS_URL || `${RELEASES}fyx-updates/builds.json`;
const FRESH_SECONDS = 120;

/** The downloads, in order. An extension is one file for every computer; Fyx has its own for Windows and for each kind of Mac. */
const LINES: (Pick<ProductLine, 'product' | 'key' | 'name' | 'worksOn' | 'mac' | 'linux'> & { holds: (offer: Offer) => boolean })[] = [
    { key: 'extension', product: 'extension', name: 'FreeAgentCoder for VS Code', worksOn: 'Windows, Mac and Linux: the same file', mac: false, holds: (o) => o.product === 'extension' },
    { key: 'fyx', product: 'fyx', name: 'Fyx for Windows', worksOn: 'Windows 10 and 11', mac: false, holds: (o) => o.product === 'fyx' && !o.platform },
    { key: 'fyx-mac-arm64', product: 'fyx', name: 'Fyx for Mac, Apple chip', worksOn: 'Macs with an M1 chip or newer', mac: true, holds: (o) => o.product === 'fyx' && o.platform === 'mac' && o.arch !== 'x64' },
    { key: 'fyx-mac-x64', product: 'fyx', name: 'Fyx for Mac, Intel', worksOn: 'Older Macs with an Intel chip', mac: true, holds: (o) => o.product === 'fyx' && o.platform === 'mac' && o.arch === 'x64' },
    { key: 'fyx-linux', product: 'fyx', name: 'Fyx for Linux', worksOn: 'Ubuntu, Fedora and most Linux desktops (AppImage)', mac: false, linux: true, holds: (o) => o.product === 'fyx' && o.platform === 'linux' },
];

const isProduct = (value: unknown): value is Product => value === 'extension' || value === 'fyx';

/** Only what looks right, and only files from our own releases: this list decides where a tester's download comes from. */
export function cleanList(raw: unknown, allowed = process.env.PUBLIC_BUILDS_URL ? new URL(process.env.PUBLIC_BUILDS_URL).origin : RELEASES): Offer[] {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((row): Offer[] => {
        const r = row as Partial<Offer> | null;
        if (!r || !isProduct(r.product) || typeof r.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(r.version)) return [];
        if (typeof r.url !== 'string' || !r.url.startsWith(allowed) || typeof r.id !== 'string' || !/^[\w.-]{1,80}$/.test(r.id)) return [];
        return [{ id: r.id, product: r.product, version: r.version, channel: isBuildChannel(r.channel) ? r.channel : 'beta', note: typeof r.note === 'string' ? r.note.slice(0, 500) : '', at: Number(r.at) || 0, bytes: Number(r.bytes) || 0, url: r.url, ...(r.platform === 'mac' ? { platform: 'mac' as const, arch: r.arch === 'x64' ? ('x64' as const) : ('arm64' as const) } : r.platform === 'linux' ? { platform: 'linux' as const, arch: r.arch === 'arm64' ? ('arm64' as const) : ('x64' as const) } : {}) }];
    });
}

/** What has been published. No answer means none for now: the page still works, with what was uploaded by hand. */
export async function publicBuilds(): Promise<Offer[]> {
    try {
        const res = await fetch(LIST_URL, { next: { revalidate: FRESH_SECONDS }, signal: AbortSignal.timeout(6000) });
        return res.ok ? cleanList(await res.json()) : [];
    } catch {
        return [];
    }
}

/** A .vsix uploaded in the admin is the same to a tester as one published. */
export const offerOfBuild = (build: Build): Offer => ({ id: build.id, product: 'extension', version: build.version, channel: build.channel, note: build.note, at: build.at, bytes: build.bytes, url: '' });

/** Published builds, as lines in the record of every version. */
export const buildOfOffer = (offer: Offer): Build => ({ id: offer.id, version: offer.version, channel: offer.channel, note: offer.note, path: '', bytes: offer.bytes, at: offer.at });

/** One line for each download, with its Latest and its Old. An upload removed in the admin is gone from here. */
export function productLines(offers: Offer[]): ProductLine[] {
    const lines: ProductLine[] = [];
    for (const { holds, ...line } of LINES) {
        const [latest, ...older] = offers.filter(holds).sort((a, b) => compareVersions(b.version, a.version) || b.at - a.at);
        if (latest) lines.push({ ...line, latest, older });
    }
    return lines;
}

export function sizeText(bytes: number): string {
    if (!bytes) return '';
    const mb = bytes / 1048576;
    return mb < 10 ? `${mb.toFixed(1)} MB` : `${Math.round(mb)} MB`;
}
