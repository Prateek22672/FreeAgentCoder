// The model behind the chat: which provider and model answer, and the reply, streamed a piece at a time.
//
// The key stays on the server (server/.env) and is never sent to the page. With no key the chat answers in demo mode
// and says so. LLM_MODEL chooses a model by name; otherwise the provider's usual one is used and, if the provider has
// retired it, one is picked from the provider's own list.
import { existsSync, readFileSync } from 'node:fs';

interface Provider {
  id: string;
  label: string;
  base: string;
  keys: string[];
  starts: string[];
  model: string;
  prefer: string[];
  signup: string;
}

export interface Turn {
  role: 'user' | 'assistant';
  content: string;
}

// Each provider's address, the environment names its key may have, how its keys start and its usual model.
export const PROVIDERS: Provider[] = __PROVIDERS__;

// Turns of the conversation sent with each question: enough context, and a request that stays small.
export const MAX_TURNS = 20;
const MAX_CHARS = 8000;

/** A problem a person can act on, said in plain words (the page shows it as it is). */
export class ChatError extends Error {}

const env = (name: string) => (process.env[name] ?? '').trim();

/** The provider the key in .env belongs to, or the service LLM_BASE_URL names; undefined means demo mode. */
export function provider(): (Provider & { key: string }) | undefined {
  const key = env('LLM_API_KEY');
  const model = env('LLM_MODEL');
  const base = env('LLM_BASE_URL');
  if (base) return { id: 'custom', label: 'Custom model', base: base.replace(/\/+$/, ''), keys: [], starts: [], key, model, prefer: [], signup: '' };
  for (const p of PROVIDERS) {
    const own = p.keys.map(env).find(Boolean) ?? '';
    if (own || (key && p.starts.some((start) => key.startsWith(start)))) return { ...p, key: own || key, model: model || p.model };
  }
  // A key that does not say whose it is: the first provider, whose answer will say if it is not theirs.
  const first = PROVIDERS[0];
  return key && first ? { ...first, key, model: model || first.model } : undefined;
}

// The model picked when the usual one was retired, per provider, for as long as the server runs.
const picked = new Map<string, string>();

/** Whether there is a model behind the chat, and which. */
export function status(): { demo: boolean; provider: string | null; model: string | null } {
  const p = provider();
  if (!p) return { demo: true, provider: null, model: null };
  return { demo: false, provider: p.label, model: picked.get(p.id) ?? (p.model || null) };
}

/** server/prompt.md, without its comments. */
export function systemPrompt(): string {
  const file = new URL('../prompt.md', import.meta.url);
  const text = existsSync(file) ? readFileSync(file, 'utf8') : 'You are a helpful assistant.';
  return text.replace(/<!--[\s\S]*?-->/g, '').trim();
}

/** The system prompt, then the latest turns, each kept to a sensible size. */
export function history(turns: Turn[]): { role: string; content: string }[] {
  const kept = turns.filter((turn) => turn.content.trim()).map((turn) => ({ role: turn.role, content: turn.content.slice(0, MAX_CHARS) }));
  return [{ role: 'system', content: systemPrompt() }, ...kept.slice(-MAX_TURNS)];
}

type Chosen = Provider & { key: string };
const headers = (p: Chosen): Record<string, string> => ({ 'Content-Type': 'application/json', ...(p.key ? { Authorization: `Bearer ${p.key}` } : {}) });

/** A current model from the provider's own list, the preferred kinds first. */
async function pickModel(p: Chosen): Promise<string | undefined> {
  try {
    const res = await fetch(`${p.base}/models`, { headers: headers(p) });
    if (!res.ok) return undefined;
    const answer = (await res.json()) as { data?: { id?: string }[] };
    const ids = (answer.data ?? []).map((m) => String(m.id ?? '').replace(/^models\//, ''));
    for (const pattern of p.prefer) {
      const found = ids.find((id) => new RegExp(pattern).test(id));
      if (found) return found;
    }
    return ids.find((id) => id && !/embed|whisper|tts|guard|moderation|image|audio|rerank/i.test(id));
  } catch {
    return undefined;
  }
}

/** What the provider's answer means for the person using the chat. */
function explain(code: number, body: string, p: Chosen): string {
  if (code === 401 || code === 403) {
    const fix = p.signup ? `Get a new one at ${p.signup}, put it in server/.env and restart the server.` : 'Check the key in server/.env and restart the server.';
    return `The ${p.label} key was not accepted (it may be mistyped or revoked). ${fix}`;
  }
  if (code === 429) return `${p.label} says there have been too many questions for now (its free limit). Wait a minute and ask again.`;
  let message = body;
  try {
    const error = (JSON.parse(body) as { error?: { message?: string } | string }).error;
    message = typeof error === 'object' && error ? (error.message ?? '') : String(error ?? '');
  } catch {
    // Not JSON: the text as it came.
  }
  return `${p.label} could not answer (${code}): ${message.trim().slice(0, 200) || 'no reason given'}.`;
}

/** The answer to the conversation, a piece at a time as the model writes it. */
export async function* reply(turns: Turn[]): AsyncGenerator<string, void, unknown> {
  const p = provider();
  if (!p) {
    yield* demo(turns);
    return;
  }
  const messages = history(turns);
  let model: string | undefined = picked.get(p.id) ?? p.model;
  if (!model) {
    model = await pickModel(p);
    if (!model) throw new ChatError('No model is set: put one in server/.env as LLM_MODEL and restart the server.');
    picked.set(p.id, model);
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${p.base}/chat/completions`, { method: 'POST', headers: headers(p), body: JSON.stringify({ model, messages, stream: true }), signal: AbortSignal.timeout(90_000) });
    } catch (error) {
      if ((error as Error).name === 'TimeoutError') throw new ChatError(`${p.label} took too long to answer. Ask again in a moment.`);
      throw new ChatError(`Could not reach ${p.label}: check the internet connection.`);
    }
    if (res.ok && res.body) {
      const decoder = new TextDecoder();
      let buffer = '';
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') return;
          let piece: string | undefined;
          try {
            piece = (JSON.parse(data) as { choices?: { delta?: { content?: string } }[] }).choices?.[0]?.delta?.content;
          } catch {
            continue;
          }
          if (piece) yield piece;
        }
      }
      return;
    }
    const body = await res.text();
    // A retired or unknown model: pick a current one from the provider's list and ask again, once.
    const retired = (res.status === 400 || res.status === 404) && /model|decommission|not found|does not exist|deprecat/i.test(body);
    if (attempt === 0 && retired && !env('LLM_MODEL')) {
      const newer = await pickModel(p);
      if (newer && newer !== model) {
        model = newer;
        picked.set(p.id, newer);
        continue;
      }
    }
    throw new ChatError(explain(res.status, body, p));
  }
}

const DEMO =
  'Demo mode: there is no API key yet, so this is not a real answer. Put a free Gemini key in server/.env as ' +
  'GEMINI_API_KEY (from https://aistudio.google.com/apikey), restart the server, and the chat answers for real. You asked: ';

/** A stand-in answer, streamed like a real one, so the whole chat works before there is a key. */
async function* demo(turns: Turn[]): AsyncGenerator<string, void, unknown> {
  const asked = [...turns].reverse().find((turn) => turn.role === 'user')?.content ?? '';
  const delay = Number(process.env.DEMO_DELAY_MS ?? 15);
  for (const word of `${DEMO}“${asked.slice(0, 200)}”`.split(' ')) {
    yield `${word} `;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}
