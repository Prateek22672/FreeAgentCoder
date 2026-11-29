import { NextResponse } from 'next/server';
import { readSpecialists } from '@/lib/specialists';
import { marketplaceStats } from '@/lib/marketplace';
import { publicReferences } from '@/lib/references';
import { publicLearning } from '@/lib/learning';
import { trialAddressNow } from '@/lib/trialRoute';
import { themesOff } from '@/lib/designThemes';

export const runtime = 'nodejs';

/**
 * What the extension reads once a day: how each specialist is tuned, and the
 * reference library it matches tasks against on the user's machine. Public —
 * it is method instructions, nothing secret — and cached so a fleet of
 * extensions checking in costs almost nothing.
 */
export async function GET(): Promise<Response> {
    // The newest version on the Marketplace, so an out-of-date extension can say an update is out.
    const [specialists, market, references, learning, trialUrl, designsOff] = await Promise.all([
        readSpecialists(),
        marketplaceStats(),
        publicReferences(),
        publicLearning().catch(() => ({ lessons: [], fyx: [], order: {} })),
        // Only while the Worker is healthy (lib/trialRoute.ts): otherwise extensions use this site until it recovers.
        trialAddressNow().catch(() => undefined),
        // The design themes the owner turned off in the admin (lib/designThemes.ts).
        themesOff().catch(() => [] as string[]),
    ]);
    return NextResponse.json(
        {
            specialists,
            references,
            learning,
            latest: market?.version && market.version !== 'unknown' ? market.version : undefined,
            // Where 0.6.8 and later send the free trial; left out while it is this site.
            trialUrl,
            designs: { off: designsOff },
        },
        { headers: { 'cache-control': 'public, max-age=600, s-maxage=600' } },
    );
}
