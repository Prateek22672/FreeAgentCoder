/**
 * The AI chat starter (create_project kind "chat"): a small server that keeps the API key and streams the model's
 * answers, and a designed chat page, in Python (FastAPI) or Node (Express), with its tests. A real chatbot build
 * spent 48 steps and 900K tokens on a model the provider had retired ("llama3-8b-8192 has been decommissioned"), a
 * key that was never set ("Invalid API Key") and a dozen throwaway test scripts. This one asks the provider for its
 * current model when the usual one is gone, runs in a demo mode that says so until there is a key, and has its tests.
 * The files are starters/chat/, through scripts/gen-chat.mjs.
 */
import { PRESETS } from '../providers/presets';
import { CHAT_NODE, CHAT_PYTHON, CHAT_SHARED } from './chatFiles';
import type { ShellInfo } from './shell';

export type ChatStack = 'python' | 'node';

/** The providers a chat can use, in the order a key is matched: OpenAI's generic "sk-" last, after OpenRouter's. */
const ORDER = ['groq', 'gemini', 'openrouter', 'cerebras', 'nvidia', 'mistral', 'openai'];
const STARTS: Record<string, string[]> = { groq: ['gsk_'], gemini: ['AIza'], openrouter: ['sk-or-'], cerebras: ['csk-'], nvidia: ['nvapi-'], openai: ['sk-'] };

/** Each provider as the chat's server reads it, from the editor's own presets, so its models stay current with it. */
export function chatProviders(): { id: string; label: string; base: string; keys: string[]; starts: string[]; model: string; prefer: string[]; signup: string }[] {
  return ORDER.flatMap((id) => {
    const p = PRESETS[id];
    if (!p) return [];
    return [{ id, label: p.label.replace(/\s*\(.*\)$/, ''), base: p.baseURL, keys: p.keyEnv, starts: STARTS[id] ?? [], model: p.defaultModel, prefer: (p.prefer ?? []).map((r) => r.source), signup: p.signupUrl ?? '' }];
  });
}

/** The project's Python, run from its folder, in the way this shell writes a path. */
export function venvPython(shell: ShellInfo, platform: NodeJS.Platform = process.platform): string {
  if (platform !== 'win32') return '.venv/bin/python';
  return shell.kind === 'bash' || shell.kind === 'sh' ? '.venv/Scripts/python' : '.venv\\Scripts\\python';
}

export function chatCommands(stack: ChatStack, shell: ShellInfo, platform: NodeJS.Platform = process.platform): { setup: { label: string; command: string }[]; test: string; run: string } {
  if (stack === 'node') {
    return { setup: [{ label: 'Install the packages', command: 'npm install express dotenv' }], test: 'npm test', run: 'npm run dev' };
  }
  const py = venvPython(shell, platform);
  return {
    setup: [
      { label: 'Create the Python environment', command: `${platform === 'win32' ? 'python' : 'python3'} -m venv .venv` },
      { label: 'Install the packages', command: `${py} -m pip install --disable-pip-version-check -q -r requirements.txt` },
    ],
    test: `${py} -m pytest -q`,
    run: `${py} -m uvicorn app.main:app --reload --port 8000`,
  };
}

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const README_SETUP: Record<ChatStack, string> = {
  python: [
    '```',
    'python -m venv .venv',
    '',
    '# Windows',
    '.venv\\Scripts\\python -m pip install -r requirements.txt',
    '.venv\\Scripts\\python -m uvicorn app.main:app --reload --port 8000',
    '',
    '# macOS, Linux',
    '.venv/bin/python -m pip install -r requirements.txt',
    '.venv/bin/python -m uvicorn app.main:app --reload --port 8000',
    '```',
  ].join('\n'),
  node: ['```', 'npm install', 'npm run dev', '```'].join('\n'),
};
const README_TEST: Record<ChatStack, string> = {
  python: '```\n.venv\\Scripts\\python -m pytest      (macOS, Linux: .venv/bin/python -m pytest)\n```',
  node: '```\nnpm test\n```',
};

/** Every file of a new chat project, its name and purpose filled in. */
export function chatFiles(stack: ChatStack, name: string, description: string, packageName: string): Record<string, string> {
  const providers = JSON.stringify(chatProviders(), null, 2);
  const files: Record<string, string> = { ...CHAT_SHARED, ...(stack === 'python' ? CHAT_PYTHON : CHAT_NODE) };
  if (stack === 'node') {
    files['package.json'] = `${JSON.stringify(
      {
        name: packageName,
        private: true,
        type: 'module',
        description,
        scripts: { dev: 'node --watch server.js', start: 'node server.js', test: 'node --test' },
        engines: { node: '>=20' },
      },
      null,
      2,
    )}\n`;
  }
  // The key goes in .env, already there and ignored by git, so the person only pastes it in.
  files['.env'] = CHAT_SHARED['.env.example']!;
  const initial = (name.trim()[0] ?? 'A').toUpperCase();
  const out: Record<string, string> = {};
  for (const [file, text] of Object.entries(files)) {
    const html = file.endsWith('.html');
    const python = file.endsWith('.py');
    out[file] = text
      .replace(/__PROVIDERS__/g, () => providers)
      .replace(/__SETUP__/g, () => README_SETUP[stack])
      .replace(/__TEST__/g, () => README_TEST[stack])
      .replace(/"__NAME__"/g, () => (python ? JSON.stringify(name) : `"${name}"`))
      .replace(/__NAME__/g, () => (html ? escapeHtml(name) : name))
      .replace(/__DESCRIPTION__/g, () => (html ? escapeHtml(description) : description))
      .replace(/__INITIAL__/g, () => escapeHtml(initial));
  }
  return out;
}

/** What the model is told once a chat project is set up. */
export function chatNextSteps(stack: ChatStack, folder: string, shell: ShellInfo, platform: NodeJS.Platform = process.platform): string {
  const cd = folder === '.' ? '' : `${folder}/`;
  const commands = chatCommands(stack, shell, platform);
  const server = stack === 'python' ? `${cd}app/main.py (the routes) and ${cd}app/llm.py (the model: provider, streaming, demo mode)` : `${cd}server.js (the routes) and ${cd}llm.js (the model: provider, streaming, demo mode)`;
  return [
    `Ready in ${folder}: an AI chat app (${stack === 'python' ? 'Python, FastAPI' : 'Node, Express'}), set up and tested. ${server}; the page is ${cd}public/ (index.html, chat.js, chat.css), served by the same server at http://localhost:8000. It streams each answer, keeps the conversation (the last 20 turns go with each question), and has Stop, New chat and three suggestions. With no key it runs in demo mode and says so, so it works end to end already.`,
    `Make it the user's: its personality, audience and rules in ${cd}prompt.md (sent to the model before every conversation), its name, greeting and three suggestions in public/index.html, its colours at the top of public/chat.css. Keep the server's routes and the page's ids as they are (chat.js uses them).`,
    "The key: never ask the user to paste a key into this chat, and never write one into a file yourself. Tell them to put one free key in .env as LLM_API_KEY (Groq: https://console.groq.com/keys, Gemini: https://aistudio.google.com/apikey) and restart the server: the provider is recognised from the key. Never write a model name you remember into the code: providers retire models (a real chatbot spent 40 steps on \"llama3-8b-8192 has been decommissioned\"); the server asks the provider for its current one. Set LLM_MODEL only when the user names a model.",
    `Run it: ${commands.run} in ${folder} with background=true, then check_page http://localhost:8000/ with a script: await page.fill('Message', 'Hello'); await page.click('Send'); await page.waitFor('Demo mode') (or the real answer once there is a key); return page.text(). Tests: ${commands.test} in ${folder}; add tests to ${stack === 'python' ? 'tests/' : 'test/'} rather than writing throwaway scripts.`,
  ].join('\n');
}
