import { handleTrial } from '@/lib/trialHandler';

export const runtime = 'nodejs';
export const maxDuration = 300;

/** The extension's free trial on this site; the same handler also runs on the Cloudflare Worker (worker/index.ts). */
export function POST(request: Request): Promise<Response> {
    return handleTrial(request);
}
