import { isSignedIn } from '@/lib/admin';
import { runAdminAgent, type AgentEvent } from '@/lib/adminAgent';
import { getChat, isChatId, saveChat, type ChatTurn } from '@/lib/adminChats';
import { maskSecrets } from '@/lib/events';

export const runtime = 'nodejs';
export const maxDuration = 300;

const MAX_TURNS = 20;
const MAX_CHARS = 8_000;

/**
 * The admin agent's endpoint: signed-in admins only. Streams NDJSON events
 * (which data it looked at, the answer as it is written, the model), so the
 * page shows progress at once, and saves the conversation when the answer
 * ends. Reads data only; it changes nothing.
 */
export async function POST(request: Request): Promise<Response> {
    if (!(await isSignedIn())) return Response.json({ error: 'Sign in on /admin first.' }, { status: 401 });
    let body: { chatId?: string; messages?: { role?: string; content?: string }[] };
    try {
        body = (await request.json()) as typeof body;
    } catch {
        return Response.json({ error: 'Not a valid request.' }, { status: 400 });
    }
    const all = (body.messages ?? [])
        .filter((m): m is { role: 'user' | 'assistant'; content: string } => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && !!m.content.trim())
        .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
    if (all.at(-1)?.role !== 'user') return Response.json({ error: 'Ask a question.' }, { status: 400 });
    const history = all.slice(-MAX_TURNS);
    const chatId = isChatId(body.chatId) ? body.chatId : undefined;

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
            // What the answer turned out to be, for the saved conversation.
            const answer: ChatTurn = { role: 'assistant', content: '', looked: [], at: Date.now() };
            const send = (event: AgentEvent) => {
                if (event.type === 'text') answer.content += event.delta;
                else if (event.type === 'reset') answer.content = '';
                else if (event.type === 'tool') answer.looked!.push(event.name);
                else if (event.type === 'model') answer.model = event.ref;
                else if (event.type === 'error') answer.error = event.message;
                try {
                    controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
                } catch {
                    // The page went away; the answer is still finished and saved.
                }
            };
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
                if (chatId) {
                    try {
                        const saved = await getChat(chatId);
                        // Earlier turns keep what was saved with them (the data looked at, the model) when they are unchanged.
                        const earlier = all.slice(0, -1).map((m, i) => (saved?.turns[i]?.role === m.role && saved.turns[i]!.content === m.content ? saved.turns[i]! : m));
                        const now = Date.now();
                        await saveChat({
                            id: chatId,
                            title: saved?.title ?? '',
                            createdAt: saved?.createdAt ?? now,
                            updatedAt: now,
                            turns: [...earlier, { ...all.at(-1)!, at: now }, answer],
                        });
                        send({ type: 'saved', id: chatId });
                    } catch {
                        // Saving must never break an answer.
                    }
                }
                controller.close();
            }
        },
    });
    return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
}
