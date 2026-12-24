import { describe, expect, it } from 'vitest';
import { Agent } from '../src/agent/agent';
import { PermissionPolicy } from '../src/agent/permissions';
import { ModelRouter } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import { addMissingEnvKeys, keysLine, keysRead } from '../src/util/envKeys';
import { MemoryWorkspace } from '../src/workspace/memory';
import { call, collect, say, ScriptedProvider } from './helpers';

const EMAIL = 'export const service = import.meta.env.VITE_EMAILJS_SERVICE_ID;\nexport const key = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;\n';

describe('keys the code reads that .env.example does not list (the desk upgrade, 28 Nov)', () => {
  it('reads VITE_ and process.env keys, leaving the tools own out', () => {
    expect(keysRead("const id = import.meta.env.VITE_EMAILJS_SERVICE_ID; if (import.meta.env.DEV) {} const p = process.env.PORT; const k = process.env.RESEND_API_KEY;")).toEqual(['VITE_EMAILJS_SERVICE_ID', 'RESEND_API_KEY']);
  });

  it('writes them to .env.example itself, beside the package.json, and only once', async () => {
    const ws = new MemoryWorkspace({ 'package.json': '{}', 'src/lib/email.ts': EMAIL });
    expect(await addMissingEnvKeys(ws, ['/src/lib/email.ts'])).toEqual([{ file: '.env.example', keys: ['VITE_EMAILJS_SERVICE_ID', 'VITE_EMAILJS_PUBLIC_KEY'], readBy: 'src/lib/email.ts' }]);
    expect(await ws.readFile('/.env.example')).toBe('# Read by src/lib/email.ts. Copy this file to .env and fill these in.\nVITE_EMAILJS_SERVICE_ID=\nVITE_EMAILJS_PUBLIC_KEY=\n');
    expect(await addMissingEnvKeys(ws, ['/src/lib/email.ts'])).toEqual([]);
  });

  it('adds only what is missing to a .env.example that exists, and keeps what it had', async () => {
    const ws = new MemoryWorkspace({ 'package.json': '{}', '.env.example': '# EmailJS dashboard\nVITE_EMAILJS_SERVICE_ID=\n', 'src/lib/email.ts': EMAIL });
    await addMissingEnvKeys(ws, ['/src/lib/email.ts']);
    expect(await ws.readFile('/.env.example')).toBe('# EmailJS dashboard\nVITE_EMAILJS_SERVICE_ID=\n\n# Read by src/lib/email.ts. Copy this file to .env and fill these in.\nVITE_EMAILJS_PUBLIC_KEY=\n');
  });

  it('says what to do in one plain line', () => {
    expect(keysLine(['RESEND_API_KEY'])).toBe('**What you need to do:** copy `.env.example` to `.env` and fill in `RESEND_API_KEY`. Until it is set, the part that uses it will not work; nothing else needs it.');
  });
});

describe('the hand-over at the end of a task', () => {
  const agentWith = (script: ReturnType<typeof call>[], files: Record<string, string> = { 'package.json': '{}' }) => {
    const ws = new MemoryWorkspace(files);
    const agent = new Agent({
      router: new ModelRouter([{ provider: new ScriptedProvider(script), model: 'm', contextWindow: 200_000 }]),
      workspace: ws,
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    return { agent, ws };
  };
  const finalReply = (events: Awaited<ReturnType<typeof collect>>) => events.filter((e) => e.type === 'assistant').at(-1);

  it('ends a reply that leaves the keys out with what to fill in, with no request sent for it', async () => {
    const { agent, ws } = agentWith([call('write_file', { path: 'src/lib/email.ts', content: EMAIL }), say('The email button is ready.')]);
    const events = await collect(agent.run('add an email button'));
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed', steps: 2 });
    const reply = finalReply(events);
    expect(reply?.type === 'assistant' && reply.message.content).toBe(
      'The email button is ready.\n\n**What you need to do:** copy `.env.example` to `.env` and fill in `VITE_EMAILJS_SERVICE_ID`, `VITE_EMAILJS_PUBLIC_KEY`. Until they are set, the parts that use them will not work; nothing else needs them.',
    );
    expect(await ws.readFile('/.env.example')).toContain('VITE_EMAILJS_PUBLIC_KEY=');
    // The model was told the file was written for it.
    const tool = events.find((e) => e.type === 'tool_end');
    expect(tool?.type === 'tool_end' && tool.result.content).toContain('so FreeAgentCoder added them to .env.example');
  });

  it('adds nothing when the reply already says it, or the keys are set in .env', async () => {
    const told = agentWith([call('write_file', { path: 'src/lib/email.ts', content: EMAIL }), say('Done. Copy .env.example to .env and add your EmailJS keys.')]);
    const reply = finalReply(await collect(told.agent.run('add an email button')));
    expect(reply?.type === 'assistant' && reply.message.content).toBe('Done. Copy .env.example to .env and add your EmailJS keys.');

    const set = agentWith([call('write_file', { path: 'src/lib/email.ts', content: EMAIL }), say('Done.')], { 'package.json': '{}', '.env': 'VITE_EMAILJS_SERVICE_ID=svc_1\nVITE_EMAILJS_PUBLIC_KEY=pk_2\n' });
    const quiet = finalReply(await collect(set.agent.run('add an email button')));
    expect(quiet?.type === 'assistant' && quiet.message.content).toBe('Done.');
  });
});
