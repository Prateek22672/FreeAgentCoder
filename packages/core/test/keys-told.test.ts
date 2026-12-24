import { describe, expect, it } from 'vitest';
import { Agent } from '../src/agent/agent';
import { PermissionPolicy } from '../src/agent/permissions';
import { ModelRouter } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import { MemoryWorkspace } from '../src/workspace/memory';
import { call, collect, say, ScriptedProvider, type Step } from './helpers';

function agentWith(script: Step[]) {
  const provider = new ScriptedProvider(script);
  const agent = new Agent({
    router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
    workspace: new MemoryWorkspace({ '/src/app.ts': 'x' }),
    tools: fileTools(),
    systemPrompt: 'test',
    permissions: new PermissionPolicy('auto'),
  });
  return { agent, provider };
}

describe('keys written to .env.example are named in the reply (29 Nov: the desk upgrade ended without them)', () => {
  it('ends a finish that does not mention .env with the keys, written by code: no request is sent back for it (7 Dec)', async () => {
    const { agent, provider } = agentWith([
      call('write_file', { path: '.env.example', content: 'VITE_EMAILJS_SERVICE_ID=\nVITE_EMAILJS_PUBLIC_KEY=\n' }),
      say('Done: invoices can be emailed now.'),
    ]);
    const events = await collect(agent.run('add email to the invoices'));
    expect(provider.requests.length).toBe(2);
    const reply = events.filter((e) => e.type === 'assistant').at(-1);
    expect(reply?.type === 'assistant' && reply.message.content).toBe(
      'Done: invoices can be emailed now.\n\n**What you need to do:** copy `.env.example` to `.env` and fill in `VITE_EMAILJS_SERVICE_ID`, `VITE_EMAILJS_PUBLIC_KEY`. Until they are set, the parts that use them will not work; nothing else needs them.',
    );
  });

  it('names the keys again when the reply that named them was sent back by a check (15 Dec)', async () => {
    let sentBack = false;
    const provider = new ScriptedProvider([
      call('write_file', { path: '.env.example', content: 'VITE_EMAILJS_PUBLIC_KEY=\n' }),
      say('Done, and every page was tested.'),
      say('Done. Set up the email config (.env from .env.example).'),
    ]);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({ '/src/app.ts': 'x' }),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
      reviewCompletion: async () => (sentBack ? undefined : ((sentBack = true), 'Check the summary.')),
    });
    const events = await collect(agent.run('add email to the invoices'));
    const reply = events.filter((e) => e.type === 'assistant').at(-1);
    expect(reply?.type === 'assistant' && reply.message.content).toContain('fill in `VITE_EMAILJS_PUBLIC_KEY`');
  });

  it('lets a finish that already names .env end as it is, and asks nothing when no keys were written', async () => {
    const told = agentWith([call('write_file', { path: '.env.example', content: 'API_KEY=\n' }), say('Done. Copy .env.example to .env and add API_KEY.')]);
    await collect(told.agent.run('add the api'));
    expect(told.provider.requests.length).toBe(2);
    const none = agentWith([call('write_file', { path: 'src/a.ts', content: 'x' }), say('Done.')]);
    await collect(none.agent.run('a change'));
    expect(none.provider.requests.length).toBe(2);
  });
});
