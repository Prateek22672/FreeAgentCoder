import { NextResponse } from 'next/server';
import { accounts } from '@/lib/account/people';
import { NoProvenAddress, whoCameBack, type Started } from '@/lib/account/providers';
import { nowSeconds, readCookie, startSession, unseal, writeCookie } from '@/lib/account/session';
import { keysOf, safeBack, sessionSecret, signInWith, siteOrigin } from '@/lib/account/setup';

export const dynamic = 'force-dynamic';

/** Back from GitHub or Google. Whatever happens, the person lands where they were, and is told when it did not work. */
export async function GET(request: Request, { params }: { params: Promise<{ provider: string }> }) {
    const { provider } = await params;
    const asked = new URL(request.url).searchParams;
    const secret = sessionSecret();
    const started = secret ? unseal<Started>('signing-in', readCookie(request, 'fac_signing_in'), secret) : undefined;

    const land = (problem?: 'cancelled' | 'address' | 'failed') => {
        const to = new URL(safeBack(started?.back, request));
        if (problem) to.searchParams.set('signin', problem);
        const response = NextResponse.redirect(to, 303);
        response.headers.set('Cache-Control', 'no-store');
        writeCookie(response, request, 'fac_signing_in', '', 0, '/api/account');
        return response;
    };

    const known = started && started.provider === provider && nowSeconds() - started.at < 600 && asked.get('state') === started.state;
    if (!known || !signInWith().includes(started.provider)) return land('failed');
    if (asked.get('error') === 'access_denied') return land('cancelled');
    const code = asked.get('code');
    if (!code) return land('failed');
    try {
        const who = await whoCameBack(keysOf(started.provider)!, code, started, `${siteOrigin(request)}/api/account/back/${started.provider}`);
        const person = await accounts()!.signIn(who);
        const response = land();
        startSession(response, request, person);
        return response;
    } catch (error) {
        if (error instanceof NoProvenAddress) return land('address');
        console.error('[account]', (error as Error).message);
        return land('failed');
    }
}
