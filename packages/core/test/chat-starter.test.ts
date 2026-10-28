import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { chatCommands, chatFiles, chatNextSteps, chatProviders } from '../src/node/chatStarter';
import { createProjectTool, nextSteps } from '../src/node/scaffold';

const core = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bash = { kind: 'bash' as const, path: 'bash', label: 'Git Bash' };
const powershell = { kind: 'powershell' as const, path: 'powershell', label: 'PowerShell' };

describe('the AI chat starter', () => {
  it('writes every file with its name and purpose filled in, and a .env ready for one key', () => {
    for (const stack of ['python', 'node'] as const) {
      const files = chatFiles(stack, 'Tom & Co Helper', 'Answers questions about our shop.', 'tom-co-helper');
      for (const [file, text] of Object.entries(files)) expect(text, file).not.toMatch(/__[A-Z]+__/);
      expect(files['public/index.html']).toContain('<title>Tom &amp; Co Helper</title>');
      expect(files['prompt.md']).toContain('You are Tom & Co Helper. Answers questions about our shop.');
      expect(files['.env']).toBe(files['.env.example']);
      expect(files['.gitignore']).toContain('.env');
    }
    const python = chatFiles('python', 'Study "Buddy"', 'Explains topics simply.', 'study-buddy');
    expect(python['app/main.py']).toContain('app = FastAPI(title="Study \\"Buddy\\"")');
    expect(Object.keys(python)).toEqual(expect.arrayContaining(['app/llm.py', 'tests/test_chat.py', 'requirements.txt', 'pytest.ini']));
    const node = chatFiles('node', 'Study Buddy', 'Explains topics simply.', 'study-buddy');
    expect(JSON.parse(node['package.json']!)).toMatchObject({ name: 'study-buddy', type: 'module', scripts: { test: 'node --test' } });
  });

  it('carries the editor’s own providers, so its models stay current with it', () => {
    const providers = chatProviders();
    const node = chatFiles('node', 'Bot', 'A bot.', 'bot')['llm.js']!;
    const python = chatFiles('python', 'Bot', 'A bot.', 'bot')['app/llm.py']!;
    expect(JSON.parse(/export const PROVIDERS = (\[[\s\S]*?\n\]);/.exec(node)![1]!)).toEqual(providers);
    expect(JSON.parse(/json\.loads\(r"""([\s\S]*?)"""\)/.exec(python)![1]!)).toEqual(providers);
    expect(providers.find((p) => p.id === 'groq')).toMatchObject({ starts: ['gsk_'], keys: ['GROQ_API_KEY'] });
    // OpenAI's keys start with the "sk-" OpenRouter's share, so it is matched last.
    expect(providers.at(-1)!.id).toBe('openai');
    expect(providers.findIndex((p) => p.id === 'openrouter')).toBeLessThan(providers.length - 1);
  });

  it('runs the project’s own Python, written the way each shell reads a path', () => {
    expect(chatCommands('python', bash, 'win32').test).toBe('.venv/Scripts/python -m pytest -q');
    expect(chatCommands('python', powershell, 'win32').run).toBe('.venv\\Scripts\\python -m uvicorn app.main:app --reload --port 8000');
    expect(chatCommands('python', bash, 'linux').setup[0]!.command).toBe('python3 -m venv .venv');
    expect(chatCommands('node', bash, 'linux')).toEqual({ setup: [{ label: 'Install the packages', command: 'npm install express dotenv' }], test: 'npm test', run: 'npm run dev' });
  });

  it('tells the model to keep keys out of the chat and model names out of the code', () => {
    const steps = chatNextSteps('python', 'study-buddy', bash, 'win32');
    expect(steps).toContain('never ask the user to paste a key into this chat');
    expect(steps).toContain('Never write a model name you remember into the code');
    expect(steps).toContain('.venv/Scripts/python -m uvicorn app.main:app --reload --port 8000 in study-buddy with background=true');
    expect(nextSteps('chat', 'study-buddy', undefined, { stack: 'node', shell: bash })).toContain('an AI chat app (Node, Express)');
  });

  it('is asked for in the words a model uses', () => {
    const tool = createProjectTool(bash);
    expect(tool.normalize!({ kind: 'chatbot', folder: 'bot', stack: 'FastAPI' })).toMatchObject({ kind: 'chat', stack: 'python' });
    expect(tool.normalize!({ kind: 'chat', folder: 'bot' })).toMatchObject({ kind: 'chat', stack: 'node' });
  });

  it('is generated from its sources (run node scripts/gen-chat.mjs after changing starters/chat/)', () => {
    const run = spawnSync(process.execPath, ['scripts/gen-chat.mjs', '--check'], { cwd: core, encoding: 'utf8' });
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
  });
});
