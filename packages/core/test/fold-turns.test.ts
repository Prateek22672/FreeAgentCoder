import { describe, expect, it } from 'vitest';
import { Agent } from '../src/agent/agent';
import { foldEarlierTurns, turnsDigest } from '../src/agent/context';
import { PermissionPolicy } from '../src/agent/permissions';
import { ModelRouter } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import type { Message } from '../src/types';
import { MemoryWorkspace } from '../src/workspace/memory';
import { collect, say, ScriptedProvider } from './helpers';

/** One turn as a long build leaves it: a request with the editor's blocks, then many masked steps. */
function turn(request: string, steps: number, reply: string, tag: string): Message[] {
  const out: Message[] = [
    { role: 'user', content: `<task-brief source="FreeAgentCoder">\nMethod: Building. ${'Follow the method. '.repeat(40)}\n</task-brief>\n\n## Request\n${request}\n\n## Project structure\nsrc/ only` },
  ];
  for (let i = 0; i < steps; i++) {
    const id = `${tag}-${i}`;
    out.push({
      role: 'assistant',
      content: '',
      toolCalls: [{ id, name: i % 3 ? 'edit_file' : 'run_command', args: i % 3 ? { path: `portfolio-website/src/components/sections/Part${i}.tsx`, old_string: 'a', new_string: 'b' } : { command: 'cd portfolio-website && npm run build 2>&1' } }],
    });
    out.push({ role: 'tool', toolCallId: id, name: i % 3 ? 'edit_file' : 'run_command', content: '[Earlier edit_file output removed to save context. Run the tool again if you need it.]' });
  }
  out.push({ role: 'assistant', content: reply });
  return out;
}

describe('earlier turns folded into one note', () => {
  it('keeps what was asked, the files written, the commands and how the last reply ended', () => {
    const digest = turnsDigest([...turn('craete a portfolio website in react', 6, 'Built the portfolio. Run npm run dev.', 'a')]);
    expect(digest).toContain('Requests:\n- craete a portfolio website in react');
    expect(digest).not.toContain('Follow the method');
    expect(digest).toContain('Files written: portfolio-website/src/components/sections/Part1.tsx');
    expect(digest).toContain('Commands run, latest last: cd portfolio-website && npm run build 2>&1');
    expect(digest).toContain('The last reply ended: Built the portfolio. Run npm run dev.');
  });

  it('folds all but the last turn, and a second fold keeps the first request', () => {
    const messages = [...turn('craete a portfolio website in react', 40, 'Paused.', 'a'), ...turn('countinue', 40, 'Paused again.', 'b'), ...turn('css did not applied', 10, 'Fixed it.', 'c')];
    const saved = foldEarlierTurns(messages, 1);
    expect(saved).toBeGreaterThan(3_000);
    expect(messages[0]).toMatchObject({ role: 'user', synthetic: true });
    expect(messages[1]!.content).toContain('css did not applied');
    expect(messages.at(-1)).toMatchObject({ content: 'Fixed it.' });
    messages.push(...turn('Continue where you left off.', 10, 'Done.', 'd'));
    foldEarlierTurns(messages, 1);
    expect(messages[0]!.content).toContain('- craete a portfolio website in react\n- countinue\n- css did not applied');
    expect(messages[1]!.content).toContain('Continue where you left off.');
  });

  it('leaves a short history alone', () => {
    const messages = turn('hi', 0, 'Hello!', 'a');
    expect(foldEarlierTurns(messages, 1)).toBe(0);
    expect(foldEarlierTurns(messages, 0)).toBe(0);
  });

  it('sends a follow-up far less than the whole chat, with the turn it carries on in full', async () => {
    const provider = new ScriptedProvider([say('Done.')]);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({}),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto-edit'),
    });
    agent.messages = [...turn('craete a portfolio website in react', 200, 'Paused.', 'a'), ...turn('countinue', 200, 'Paused after 1M tokens.', 'b')];
    const before = JSON.stringify(agent.messages).length;
    const events = await collect(agent.run('Continue where you left off.'));
    expect(events.some((e) => e.type === 'compacted')).toBe(true);
    const sent = provider.requests[0]!.messages;
    expect(JSON.stringify(sent).length).toBeLessThan(before * 0.6);
    expect(sent[0]!.content).toContain('- craete a portfolio website in react');
    // The turn being continued is all there, step by step.
    expect(sent.filter((m) => m.role === 'tool')).toHaveLength(200);
    expect(sent.at(-1)!.content).toBe('Continue where you left off.');
  });
});
