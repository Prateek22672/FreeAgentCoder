import { describe, expect, it } from 'vitest';
import { Agent } from '../src/agent/agent';
import { extractTextToolCalls } from '../src/agent/textcalls';
import { PermissionPolicy } from '../src/agent/permissions';
import { ModelRouter } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import { MemoryWorkspace } from '../src/workspace/memory';
import { collect, say, ScriptedProvider } from './helpers';

const NAMES = new Set(['read_file', 'write_file', 'edit_file']);
const PARAMS = new Map<string, Record<string, string>>([
  ['read_file', { path: 'string', offset: 'integer', limit: 'integer' }],
  ['write_file', { path: 'string', content: 'string' }],
  ['edit_file', { path: 'string', old_string: 'string', new_string: 'string', replace_all: 'boolean' }],
]);

describe("tool calls written as Cline's XML (the study's rank 4)", () => {
  it('recovers a known tool with its parameters, typed by the schema', () => {
    const got = extractTextToolCalls('Reading it first.\n<read_file>\n<path>server/app.ts</path>\n<offset>10</offset>\n</read_file>', NAMES, PARAMS);
    expect(got?.calls[0]).toMatchObject({ name: 'read_file', args: { path: 'server/app.ts', offset: 10 } });
    expect(got?.text).toBe('Reading it first.');
  });

  it('reads file text up to the last closing tag, so code holding the tag still parses', () => {
    const content = 'const a = "</content>";\nexport default a;';
    const got = extractTextToolCalls(`<write_file><path>a.ts</path><content>\n${content}\n</content></write_file>`, NAMES, PARAMS);
    expect(got?.calls[0]?.args.content).toBe(content);
  });

  it('runs nothing that is unclosed, unknown, or ordinary HTML', () => {
    expect(extractTextToolCalls('<read_file><path>a.ts</path>', NAMES, PARAMS)).toBeNull();
    expect(extractTextToolCalls('<delete_everything><path>/</path></delete_everything>', NAMES, PARAMS)).toBeNull();
    expect(extractTextToolCalls('Use <div><p>text</p></div> for it.', NAMES, PARAMS)).toBeNull();
  });
});

describe('call markup that cleaning takes out', () => {
  it('is said to the model once, not dropped in silence', async () => {
    const provider = new ScriptedProvider([say('Now editing.\n@@ apply theCALL_TOOL name=edit_file path=a.ts'), say('Done: a.ts already says hello.')]);
    const agent = new Agent({
      router: new ModelRouter([{ provider, model: 'fake', contextWindow: 200_000 }]),
      workspace: new MemoryWorkspace({ 'a.txt': 'hello' }),
      tools: fileTools(),
      systemPrompt: 'test',
      permissions: new PermissionPolicy('auto'),
    });
    await collect(agent.run('edit a.txt'));
    expect(provider.requests).toHaveLength(2);
    expect(JSON.stringify(provider.requests[1]!.messages)).toContain('tool-call text written into it instead of a tool call');
  });
});
