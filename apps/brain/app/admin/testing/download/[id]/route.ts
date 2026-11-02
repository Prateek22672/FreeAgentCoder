import { isSignedIn } from '@/lib/admin';
import { getSubmission, signedDownloadUrl } from '@/lib/testing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** One zip, for the admin only: a fresh link that lasts minutes, made when the button is pressed. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
    if (!(await isSignedIn())) return new Response('Sign in first.', { status: 401 });
    const { id } = await params;
    const submission = await getSubmission(id);
    if (!submission) return new Response('That submission is not known.', { status: 404 });
    if (submission.zipRemovedAt) return new Response('This zip was removed to free space.', { status: 410 });
    try {
        const url = await signedDownloadUrl(submission);
        return new Response(null, { status: 302, headers: { location: url, 'cache-control': 'no-store' } });
    } catch (error) {
        console.error('[testing] download:', error instanceof Error ? error.message : error);
        return new Response('Storage did not give a link. Please try again in a minute.', { status: 502 });
    }
}
