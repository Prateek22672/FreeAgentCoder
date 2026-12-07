import { describe, expect, it } from 'vitest';
import { Agent } from '../src/agent/agent';
import { fakeToolOutput, withoutFakeOutput } from '../src/agent/honesty';
import { PermissionPolicy } from '../src/agent/permissions';
import { ModelRouter } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import { MemoryWorkspace } from '../src/workspace/memory';
import { call, collect, say, ScriptedProvider, type Step } from './helpers';

describe('tool output a reply made up (release check run 9)', () => {
  it('finds lines in the tools\' own words that no tool returned', () => {
    const reply = 'Ran the check.\n```\nYour script returned: {"saved":"Expense created"}\n```\nDone! The browser check passed.';
    expect(fakeToolOutput(reply, '')).toEqual(['Your script returned: {"saved":"Expense created"}']);
    expect(fakeToolOutput('Built it.\nExit code: 0\nAll good.', 'Exit code: 1\nnpm ERR!')).toEqual(['Exit code: 0']);
  });

  it('finds a made-up file listing, and leaves a real one quoted', () => {
    const made = 'Here is server.js:\n1\tconst express = require("express");\n2\tconst app = express();\n3\tapp.listen(4000);';
    expect(fakeToolOutput(made, '')).toHaveLength(3);
    const real = '1\tconst express = require("express");\n2\tconst app = express();\n3\tapp.listen(4000);\n';
    expect(fakeToolOutput(made, real)).toEqual([]);
  });

  it('leaves ordinary replies, code and quotes of real results alone', () => {
    expect(fakeToolOutput('Done! The pricing page now has a yearly switch.', '')).toEqual([]);
    expect(fakeToolOutput('```js\nconst code = 0;\n```', '')).toEqual([]);
    expect(fakeToolOutput('Your script returned: 3', 'Loaded x in a browser: no errors.\nYour script returned: 3')).toEqual([]);
  });

  it('takes the made-up lines out, and the fence they leave empty', () => {
    const reply = 'Checked.\n```\nYour script returned: ok\n```\nDone.';
    expect(withoutFakeOutput(reply, fakeToolOutput(reply, ''))).toBe('Checked.\nDone.');
  });

  it('sends a finish built on made-up results back once, to run the check for real', async () => {
    const steps: Step[] = [
      call('read_file', { path: 'a.txt' }),
      say('Checked it.\nYour script returned: {"saved":true}\nDone! The browser check passed.'),
      say('I have not run the browser check. a.txt says hello.'),
    ];
    const provider = new ScriptedProvider(steps);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({ 'a.txt': 'hello' }),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    const events = await collect(agent.run('check a.txt'));
    expect(provider.requests).toHaveLength(3);
    expect(events.some((e) => e.type === 'notice' && e.message.includes('no tool returned'))).toBe(true);
    // The made-up line is not in the history the next step read.
    expect(JSON.stringify(provider.requests[2]!.messages)).not.toContain('{"saved":true}');
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'completed' });
  });
});

describe('what fills the context', () => {
  it('splits it into instructions, tool definitions, the conversation and tool results, adding up to the total', async () => {
    const provider = new ScriptedProvider([call('read_file', { path: 'a.txt' }), say('It says hello.')]);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({ 'a.txt': 'hello '.repeat(200) }),
      tools: fileTools(),
      systemPrompt: 'You are a coding agent. '.repeat(20),
      permissions: new PermissionPolicy('auto'),
    });
    await collect(agent.run('what does a.txt say?'));
    const parts = agent.contextParts();
    const sum = parts.instructions + parts.tools + parts.chat + parts.results;
    expect(Math.abs(sum - agent.contextTokens())).toBeLessThanOrEqual(3);
    expect(parts.results).toBeGreaterThan(0);
    expect(parts.instructions).toBeGreaterThan(0);
  });
});
