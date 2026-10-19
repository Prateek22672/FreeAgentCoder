import { isSignedIn } from '@/lib/admin';
import { deleteChat, getChat, listChats } from '@/lib/adminChats';

export const runtime = 'nodejs';

/** The admin agent's saved conversations: the list, one conversation (?id=), or delete one (DELETE ?id=). Signed-in admins only. */
export async function GET(request: Request): Promise<Response> {
    if (!(await isSignedIn())) return Response.json({ error: 'Sign in on /admin first.' }, { status: 401 });
    const id = new URL(request.url).searchParams.get('id');
    if (id) {
        const chat = await getChat(id);
        return chat ? Response.json(chat, { headers: { 'cache-control': 'no-store' } }) : Response.json({ error: 'Not found.' }, { status: 404 });
    }
    return Response.json({ chats: await listChats() }, { headers: { 'cache-control': 'no-store' } });
}

export async function DELETE(request: Request): Promise<Response> {
    if (!(await isSignedIn())) return Response.json({ error: 'Sign in on /admin first.' }, { status: 401 });
    const id = new URL(request.url).searchParams.get('id') ?? '';
    await deleteChat(id);
    return Response.json({ ok: true });
}
