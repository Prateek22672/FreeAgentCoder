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
  it('sends a finish that does not mention .env back once, with the keys', async () => {
    const { agent, provider } = agentWith([
      call('write_file', { path: '.env.example', content: 'VITE_EMAILJS_SERVICE_ID=\nVITE_EMAILJS_PUBLIC_KEY=\n' }),
      say('Done: invoices can be emailed now.'),
      say('Done. What you need to do: copy .env.example to .env and add VITE_EMAILJS_SERVICE_ID and VITE_EMAILJS_PUBLIC_KEY from dashboard.emailjs.com.'),
    ]);
    await collect(agent.run('add email to the invoices'));
    expect(provider.requests.length).toBe(3);
    const note = JSON.stringify(provider.requests[2]!.messages);
    expect(note).toContain('VITE_EMAILJS_SERVICE_ID, VITE_EMAILJS_PUBLIC_KEY to .env.example');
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
