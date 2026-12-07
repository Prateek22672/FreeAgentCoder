import { isSignedIn } from '@/lib/admin';
import { publicBuilds } from '@/lib/publicBuilds';
import { currentTester, listBuilds, rememberDownload, signedBuildUrl } from '@/lib/testing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** A build, for a signed-in tester or the admin: a fresh link that lasts minutes, made when the button is pressed. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
    const tester = await currentTester();
    if (!tester && !(await isSignedIn())) return Response.redirect(new URL('/testers', _request.url), 303);
    const { id } = await params;
    const offer = (await publicBuilds()).find((o) => o.id === id);
    if (offer) {
        if (tester) await rememberDownload(tester.id, offer.version, offer.platform === 'mac' ? 'fyx-mac' : offer.platform === 'linux' ? 'fyx-linux' : offer.product).catch(() => undefined);
        return new Response(null, { status: 302, headers: { location: offer.url, 'cache-control': 'no-store' } });
    }
    const build = (await listBuilds()).find((b) => b.id === id);
    if (!build || build.removedAt) return new Response('That build is no longer here. Go back to your testing page for the newest one.', { status: 404 });
    try {
        const location = await signedBuildUrl(build);
        if (tester) await rememberDownload(tester.id, build.version).catch(() => undefined);
        return new Response(null, { status: 302, headers: { location, 'cache-control': 'no-store' } });
    } catch (error) {
        console.error('[testing] build download:', error instanceof Error ? error.message : error);
        return new Response('Storage did not give a link. Please try again in a minute.', { status: 502 });
    }
}
