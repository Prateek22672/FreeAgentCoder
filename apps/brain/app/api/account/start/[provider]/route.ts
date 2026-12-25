import { NextResponse } from 'next/server';
import { accounts } from '@/lib/account/people';
import { signInAddress, type Started } from '@/lib/account/providers';
import { nowSeconds, random, seal, startSession, writeCookie } from '@/lib/account/session';
import { keysOf, pretend, PROVIDER_IDS, safeBack, sessionSecret, signInWith, siteOrigin, type ProviderId } from '@/lib/account/setup';

export const dynamic = 'force-dynamic';

/** Off to GitHub or Google. What the sign-in began with waits in a cookie until they are back. */
export async function GET(request: Request, { params }: { params: Promise<{ provider: string }> }) {
    const provider = (await params).provider as ProviderId;
    const back = safeBack(new URL(request.url).searchParams.get('back'), request);
    if (!PROVIDER_IDS.includes(provider) || !signInWith().includes(provider)) return NextResponse.redirect(back, 303);
    if (pretend()) {
        const person = await accounts()!.signIn({ provider, providerId: '1', email: 'sample@example.com', name: 'Sample Person' });
        const response = NextResponse.redirect(back, 303);
        startSession(response, request, person);
        return response;
    }
    const started: Started = { provider, state: random(), verifier: random(), nonce: random(), back, at: nowSeconds() };
    const response = NextResponse.redirect(signInAddress(keysOf(provider)!, started, `${siteOrigin(request)}/api/account/back/${provider}`), 303);
    response.headers.set('Cache-Control', 'no-store');
    writeCookie(response, request, 'fac_signing_in', seal('signing-in', started, sessionSecret()!), 600, '/api/account');
    return response;
}
