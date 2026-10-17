import { isSignedIn } from '@/lib/admin';
import { runAdminAgent, type AgentEvent } from '@/lib/adminAgent';
import { maskSecrets } from '@/lib/events';

export const runtime = 'nodejs';
export const maxDuration = 300;

const MAX_TURNS = 20;
const MAX_CHARS = 8_000;

/**
 * The admin agent's endpoint: signed-in admins only. Streams NDJSON events
 * (which data it looked at, the answer as it is written, the model), so the
 * page shows progress at once. Reads data only; it changes nothing.
 */
export async function POST(request: Request): Promise<Response> {
    if (!(await isSignedIn())) return Response.json({ error: 'Sign in on /admin first.' }, { status: 401 });
    let body: { messages?: { role?: string; content?: string }[] };
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return Response.json({ error: 'Not a valid request.' }, { status: 400 });
    }
    const history = (body.messages ?? [])
        .filter((m): m is { role: 'user' | 'assistant'; content: string } => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && !!m.content.trim())
        .slice(-MAX_TURNS)
        .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
    if (history.at(-1)?.role !== 'user') return Response.json({ error: 'Ask a question.' }, { status: 400 });

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
            const send = (event: AgentEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
            try {
                await runAdminAgent(history, send, request.signal);
            } catch (error) {
                const raw = maskSecrets(error instanceof Error ? error.message : String(error));
                send({
                    type: 'error',
                    message: request.signal.aborted
                        ? 'Stopped.'
                        : /rate limit|quota|429|exhausted|per day/i.test(raw)
                          ? 'The pool’s models are busy or out of requests right now. Try again in a minute.'
                          : `The model could not answer: ${raw.split('\n')[0]!.slice(0, 200)}`,
                });
            } finally {
                controller.close();
            }
        },
    });
    return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
}
