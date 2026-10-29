// The model behind the chat: which provider and model answer, and the reply, streamed a piece at a time.
//
// The key stays on the server (in .env) and is never sent to the page. With no key the chat runs in demo mode and
// says so. The model is the provider's current one: LLM_MODEL chooses one by name; otherwise the server uses the
// provider's usual model and, if the provider has retired it, picks again from the provider's own list.
import { existsSync, readFileSync } from 'node:fs';

const ROOT = new URL('.', import.meta.url);
// Each provider's address, the environment names its key may have, how its keys start, its usual model, and the
// names to prefer when picking another from its list.
export const PROVIDERS = __PROVIDERS__;
// Turns of the conversation sent with each question: enough context, and a request that stays small.
export const MAX_TURNS = 20;
const MAX_CHARS = 8000;

/** A problem a person can act on, said in plain words (the page shows it as it is). */
export class ChatError extends Error {}

const env = (name) => (process.env[name] ?? '').trim();

/** The provider the key in .env belongs to, or the service LLM_BASE_URL names; undefined means demo mode. */
export function provider() {
  const key = env('LLM_API_KEY');
  const model = env('LLM_MODEL');
  const base = env('LLM_BASE_URL');
  if (base) return { id: 'custom', label: 'Custom model', base: base.replace(/\/+$/, ''), key, model, prefer: [], signup: '' };
  for (const p of PROVIDERS) {
    const own = p.keys.map(env).find(Boolean) ?? '';
    if (own || (key && p.starts.some((start) => key.startsWith(start)))) return { ...p, key: own || key, model: model || p.model };
  }
  // A key that does not say whose it is: the first provider, whose answer will say if it is not theirs.
  if (key) return { ...PROVIDERS[0], key, model: model || PROVIDERS[0].model };
  return undefined;
}

// The model picked when the usual one was retired, per provider, for as long as the server runs.
const picked = new Map();

export function status() {
  const p = provider();
  if (!p) return { ok: true, demo: true, provider: null, model: null };
  return { ok: true, demo: false, provider: p.label, model: picked.get(p.id) ?? (p.model || null) };
}

/** prompt.md, without its comments. */
export function systemPrompt() {
  const file = new URL('prompt.md', ROOT);
  const text = existsSync(file) ? readFileSync(file, 'utf8') : 'You are a helpful assistant.';
  return text.replace(/<!--[\s\S]*?-->/g, '').trim();
}

/** The system prompt, then the latest turns, each kept to a sensible size. */
export function conversation(messages) {
  const turns = messages
    .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && String(m.content ?? '').trim())
    .map((m) => ({ role: m.role, content: String(m.content).slice(0, MAX_CHARS) }));
  return [{ role: 'system', content: systemPrompt() }, ...turns.slice(-MAX_TURNS)];
}

const headers = (p) => ({ 'Content-Type': 'application/json', ...(p.key ? { Authorization: `Bearer ${p.key}` } : {}) });

/** A current model from the provider's own list, the preferred kinds first. */
export async function pickModel(p) {
  try {
    const res = await fetch(`${p.base}/models`, { headers: headers(p) });
    if (!res.ok) return undefined;
    const ids = ((await res.json()).data ?? []).map((m) => String(m.id ?? '').replace(/^models\//, ''));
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
export function explain(code, body, p) {
  if (code === 401 || code === 403) {
    const fix = p.signup ? `Get a new one at ${p.signup}, put it in .env and restart the server.` : 'Check the key in .env and restart the server.';
    return `The ${p.label} key in .env was not accepted (it may be mistyped or revoked). ${fix}`;
  }
  if (code === 429) return `${p.label} says there have been too many questions for now (its free limit). Wait a minute and ask again.`;
  let message = body;
  try {
    const error = JSON.parse(body).error;
    message = typeof error === 'object' && error ? (error.message ?? '') : String(error ?? '');
  } catch {
    // Not JSON: the text as it came.
  }
  return `${p.label} could not answer (${code}): ${String(message).trim().slice(0, 200) || 'no reason given'}.`;
}

/** The answer to the conversation, a piece at a time as the model writes it. */
export async function* reply(messages) {
  const p = provider();
  if (!p) {
    yield* demo(messages);
    return;
  }
  const history = conversation(messages);
  let model = picked.get(p.id) ?? p.model;
  if (!model) {
    model = await pickModel(p);
    if (!model) throw new ChatError('No model is set: put one in .env as LLM_MODEL and restart the server.');
    picked.set(p.id, model);
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    let res;
    try {
      res = await fetch(`${p.base}/chat/completions`, { method: 'POST', headers: headers(p), body: JSON.stringify({ model, messages: history, stream: true }), signal: AbortSignal.timeout(90_000) });
    } catch (error) {
      if (error?.name === 'TimeoutError') throw new ChatError(`${p.label} took too long to answer. Ask again in a moment.`);
      throw new ChatError(`Could not reach ${p.label}: check the internet connection.`);
    }
    if (res.ok) {
      const decoder = new TextDecoder();
      let buffer = '';
      for await (const chunk of res.body) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') return;
          let piece;
          try {
            piece = JSON.parse(data).choices?.[0]?.delta?.content;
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
        picked.set(p.id, (model = newer));
        continue;
      }
    }
    throw new ChatError(explain(res.status, body, p));
  }
}

const DEMO =
  'Demo mode: there is no API key yet, so this is not a real answer. Put a free key in .env as LLM_API_KEY ' +
  '(from https://console.groq.com/keys or https://aistudio.google.com/apikey), restart the server, and the chat ' +
  'answers for real. You asked: ';

/** A stand-in answer, streamed like a real one, so the whole chat works before there is a key. */
async function* demo(messages) {
  const asked = [...messages].reverse().find((m) => m?.role === 'user')?.content ?? '';
  const delay = Number(process.env.DEMO_DELAY_MS ?? 25);
  for (const word of `${DEMO}“${String(asked).slice(0, 200)}”`.split(' ')) {
    yield `${word} `;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}
