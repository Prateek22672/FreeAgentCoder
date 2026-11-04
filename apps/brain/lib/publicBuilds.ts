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
}

export interface ProductLine {
    product: Product;
    latest: Offer;
    older: Offer[];
}

const RELEASES = 'https://github.com/Prateek22672/FreeAgentCoder-Codeloft/releases/download/';
const LIST_URL = process.env.PUBLIC_BUILDS_URL || `${RELEASES}fyx-updates/builds.json`;
const FRESH_SECONDS = 120;

export const PRODUCT_NAME: Record<Product, string> = { extension: 'FreeAgentCoder for VS Code', fyx: 'Fyx for your desktop' };

/** Which computers a build runs on. An extension is one file for all of them; Fyx is built for Windows only so far. */
export const PRODUCT_WORKS_ON: Record<Product, string> = { extension: 'Windows, Mac and Linux: the same file', fyx: 'Windows only for now' };

const isProduct = (value: unknown): value is Product => value === 'extension' || value === 'fyx';

/** Only what looks right, and only files from our own releases: this list decides where a tester's download comes from. */
export function cleanList(raw: unknown, allowed = process.env.PUBLIC_BUILDS_URL ? new URL(process.env.PUBLIC_BUILDS_URL).origin : RELEASES): Offer[] {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((row): Offer[] => {
        const r = row as Partial<Offer> | null;
        if (!r || !isProduct(r.product) || typeof r.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(r.version)) return [];
        if (typeof r.url !== 'string' || !r.url.startsWith(allowed) || typeof r.id !== 'string' || !/^[\w.-]{1,80}$/.test(r.id)) return [];
        return [{ id: r.id, product: r.product, version: r.version, channel: isBuildChannel(r.channel) ? r.channel : 'beta', note: typeof r.note === 'string' ? r.note.slice(0, 500) : '', at: Number(r.at) || 0, bytes: Number(r.bytes) || 0, url: r.url }];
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

/** One line for each product, with its Latest and its Old. An upload removed in the admin is gone from here. */
export function productLines(offers: Offer[]): ProductLine[] {
    const lines: ProductLine[] = [];
    for (const product of ['extension', 'fyx'] as const) {
        const mine = offers.filter((o) => o.product === product).sort((a, b) => compareVersions(b.version, a.version) || b.at - a.at);
        const [latest, ...older] = mine;
        if (latest) lines.push({ product, latest, older });
    }
    return lines;
}

export function sizeText(bytes: number): string {
    if (!bytes) return '';
    const mb = bytes / 1048576;
    return mb < 10 ? `${mb.toFixed(1)} MB` : `${Math.round(mb)} MB`;
}
