import 'server-only';
import { marketplaceStats } from '@/lib/marketplace';
import { versionsInUse } from '@/lib/testing';
import { cleanVersion, SUGGESTED_VERSIONS } from '@/lib/testRules';
import { compareVersions } from '@/lib/versionCharts';

/**
 * Which version the page is about: the one in the address, or else what is
 * published right now, because that is what a tester has installed. Any version
 * a run exists for, and any typed one, stays on offer.
 */
export async function pickVersion(requested: unknown, submissions: { version: string }[]): Promise<{ version: string; versions: string[]; published?: string }> {
    const market = await marketplaceStats().catch(() => undefined);
    const published = market ? cleanVersion(market.version) : undefined;
    const version = cleanVersion(requested) ?? published ?? SUGGESTED_VERSIONS[0]!;
    const versions = [...new Set([...versionsInUse(submissions), version, ...(published ? [published] : [])])].sort((a, b) => compareVersions(b, a));
    return { version, versions, published };
}
