import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { chatKitFiles, wantsChatAccounts, writeChatAccounts } from '../src/node/chat-kit';
import { writeFiles } from '../src/node/scaffold';

/** The release check's chatbot request, the run that cost 4.1M tokens on 16 Dec and never let anyone in. */
const CHATBOT =
  'Build an AI chatbot app with sign-in. Each user chats with an assistant on a chat page, sees their past conversations in a side list and can open or delete one. Replies come from the Gemini API when GEMINI_API_KEY is set in the server’s .env, and from a short built-in reply otherwise, so it works without a key.';

const roots: string[] = [];
afterAll(async () => {
  for (const root of roots) await fs.rm(root, { recursive: true, force: true });
});

describe('the chatbot with accounts (16 Dec)', () => {
  it('is for a chatbot whose users sign in, and no other', () => {
    expect(wantsChatAccounts(CHATBOT)).toBe(true);
    expect(wantsChatAccounts('A chat app with login for my class')).toBe(true);
    for (const request of [
      'Add an AI chatbot to my bakery website',
      'A notes app with sign-up and sign-in',
      'An AI chatbot with accounts in Python',
      'A Next.js chat app where each user signs in',
    ]) {
      expect(wantsChatAccounts(request), request).toBe(false);
    }
  });

  it('fills in the name and the providers, the named one first', () => {
    const files = chatKitFiles('Mitra', 'A study helper', `${CHATBOT} Use Groq.`);
    for (const [file, text] of Object.entries(files)) expect(text, file).not.toMatch(/__(NAME|DESCRIPTION|PROVIDERS)__/);
    expect(files['server/prompt.md']).toContain('Mitra');
    expect(files['server/src/llm.ts']).toMatch(/"id": "groq"[\s\S]*"id": "gemini"/);
  });

  it('plugs into the full-stack starter as it is today', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fac-chat-kit-'));
    roots.push(dir);
    const starter = await writeFiles('fullstack', dir, 'Mitra', 'A study helper', undefined, undefined, 'node', CHATBOT, undefined, true);
    // No marketing page in front of a chat: the request asked for none.
    expect(starter).not.toContain('client/src/components/SiteLayout.tsx');
    // It throws, naming the line, when the starter has moved on and the kit no longer fits.
    await writeChatAccounts(dir, 'Mitra', 'A study helper', CHATBOT);
    const read = (file: string) => fs.readFile(path.join(dir, file), 'utf8');
    expect(await read('server/src/app.ts')).toContain("app.use('/api/chat', chat);");
    expect(await read('server/src/shared/api.ts')).toContain("export type * from './chat.js';");
    expect(JSON.parse(await read('server/package.json')).scripts.test).toBe('tsx --test test/chat.test.ts');
    expect(await read('server/.env')).toContain('GEMINI_API_KEY=');
    expect(await read('AGENTS.md')).toContain('## The chat');
    expect(await read('AGENTS.md')).not.toContain("The signed-in app's frame");
    for (const gone of ['client/src/pages/Home.tsx', 'client/src/pages/Dashboard.tsx']) {
      await expect(fs.stat(path.join(dir, gone)), gone).rejects.toThrow();
    }
    // The router the kit writes asks for no page that was taken away.
    const router = await read('client/src/router.tsx');
    for (const [, from] of router.matchAll(/from '(\.\/[^']+)'/g)) {
      await expect(fs.stat(path.join(dir, 'client/src', `${from}.tsx`)), from).resolves.toBeTruthy();
    }
  });
});
