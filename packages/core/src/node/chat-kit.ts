/**
 * The chatbot with accounts (16 Dec 2026). Asked for a chatbot with sign-in and saved conversations, the model took the
 * plain chat starter, which has neither users nor a database, and hand-built both: 4.1M tokens and a sign-in that never
 * opened the chat. This is the full-stack starter's tested sign-in and database with the chat written on top.
 */
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { CHAT_KIT_FILES } from './chatKitFiles';
import { chatProviders } from './chatStarter';

/** A chatbot whose users sign in. Python or Next.js asked for by name is left to their own starters. */
export function wantsChatAccounts(request: string): boolean {
  return (
    /\b(?:chat ?bot|ai (?:chat|assistant)|chat (?:app|application|assistant)|assistant on a chat page)\b/i.test(request) &&
    /\b(?:sign[- ]?(?:in|up)|log[- ]?in|log ?on|accounts?|each user|per user|every user)\b/i.test(request) &&
    !/\b(?:python|django|flask|fastapi|next\.?js)\b/i.test(request)
  );
}

/** The kit's files for this app. The provider the request names comes first, so its key is the one used. */
export function chatKitFiles(name: string, description: string, request: string): Record<string, string> {
  const named = (id: string) => Number(new RegExp(`\\b${id}\\b`, 'i').test(request));
  const providers = JSON.stringify(chatProviders().sort((a, b) => named(b.id) - named(a.id)), null, 2);
  return Object.fromEntries(
    Object.entries(CHAT_KIT_FILES).map(([file, text]) => [file, text.replace('__PROVIDERS__', () => providers).replace(/__NAME__/g, () => name).replace(/__DESCRIPTION__/g, () => description)]),
  );
}

const ENV_KEYS = `
# The chat's model. Put one key in server/.env and restart the server; with none, the chat answers in demo mode.
# A free Gemini key: https://aistudio.google.com/apikey
GEMINI_API_KEY=
# Or a key for another service (Groq, OpenRouter, OpenAI and others are recognised from it).
LLM_API_KEY=
# Optional: a model by name, and any OpenAI-compatible service's address.
LLM_MODEL=
LLM_BASE_URL=
`;

const NOTES = `
## The chat
- Asking and saved conversations: server/src/routes/chat.ts (POST /api/chat streams; GET and DELETE /api/conversations), model server/src/models/conversation.ts.
- The model behind it: server/src/llm.ts (GEMINI_API_KEY or another key in server/.env; demo mode with none). Its personality: server/prompt.md.
- The page: client/src/pages/Chat.tsx, the signed-in home at /dashboard. Tests: npm test in server/.
`;

/** Puts the chat on a full-stack project just written in dir. Returns the files written or changed. */
export async function writeChatAccounts(dir: string, name: string, description: string, request: string): Promise<string[]> {
  const written: string[] = [];
  const put = async (file: string, content: string) => {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), content, 'utf8');
    written.push(file);
  };
  const read = (file: string) => fs.readFile(path.join(dir, file), 'utf8');
  /** A line of the starter's replaced: said loudly if the starter no longer has it, rather than left unplugged. */
  const patch = async (file: string, changes: [string, string][]) => {
    let text = await read(file);
    for (const [from, to] of changes) {
      if (!text.includes(from)) throw new Error(`The chat kit does not fit the starter: ${file} has no "${from}".`);
      text = text.replace(from, () => to);
    }
    await put(file, text);
  };

  for (const [file, content] of Object.entries(chatKitFiles(name, description, request))) await put(file, content);
  await patch('server/src/app.ts', [
    ["import { auth } from './routes/auth.js';", "import { auth } from './routes/auth.js';\nimport { chat, conversations } from './routes/chat.js';"],
    ["app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));", "app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true, exposedHeaders: ['X-Conversation-Id'] }));"],
    ["app.use('/api/auth', auth);", "app.use('/api/auth', auth);\n  app.use('/api/chat', chat);\n  app.use('/api/conversations', conversations);"],
  ]);
  await put('server/src/shared/api.ts', `${await read('server/src/shared/api.ts')}\nexport type * from './chat.js';\n`);
  const manifest = JSON.parse(await read('server/package.json')) as { scripts?: Record<string, string> };
  manifest.scripts = { ...manifest.scripts, test: 'tsx --test test/chat.test.ts' };
  await put('server/package.json', `${JSON.stringify(manifest, null, 2)}\n`);
  const settings = `${await read('server/.env.example')}${ENV_KEYS}`;
  await put('server/.env.example', settings);
  // Ready to paste the key into (git ignores it).
  if (!(await fs.stat(path.join(dir, 'server/.env')).catch(() => null))) await put('server/.env', settings);
  // The starter's note on the side-panel frame does not hold here: the chat has a frame of its own.
  await put('AGENTS.md', `${(await read('AGENTS.md')).replace(/^- The signed-in app's frame:.*\n/m, '')}${NOTES}`);
  // The starter's home page and dashboard: the chat is both, and nothing points to them now.
  for (const unused of ['client/src/pages/Home.tsx', 'client/src/pages/Dashboard.tsx']) await fs.rm(path.join(dir, unused), { force: true });
  return written;
}

/** What the model is told: the app is built. */
export function chatKitWords(folder: string): string {
  const cd = folder === '.' ? '' : `${folder}/`;
  return [
    `Ready in ${folder === '.' ? 'the workspace' : folder}: a full-stack chatbot (React client, Express and MongoDB server, TypeScript) written from tested files; npm run build and the server's tests already pass.`,
    'It has: sign-up, sign-in and sign-out; a chat page with past conversations in a side list (a drawer on a phone); new chat, open, delete after a confirm; a title made from the first message; search by what was said; replies streamed with a Stop button; each user sees only their own. Replies come from Gemini when GEMINI_API_KEY is in server/.env (other keys and LLM_BASE_URL work too), and a short demo reply with none.',
    `Files: ${cd}server/prompt.md (the assistant's personality: fit it to the request's purpose), ${cd}server/src/llm.ts, ${cd}server/src/routes/chat.ts, ${cd}server/src/models/conversation.ts, ${cd}client/src/pages/Chat.tsx.`,
    `Run it: npm run dev ${folder === '.' ? '' : `in ${folder} `}(API 4000, page 5173). With no MONGODB_URI a development MongoDB starts by itself, with a demo account demo@example.com / Demo-pass-123. Tests: npm test in ${cd}server.`,
    'This is the app the request describes, and a later message asking for titles or search is already covered. Change only what is asked that is not above, then npm run build once. Do not rewrite these files or read them to check them. Before finishing, leave the app running (npm run dev in the background): FreeAgentCoder signs up a test account and signs in itself to check it.',
  ].join('\n');
}
