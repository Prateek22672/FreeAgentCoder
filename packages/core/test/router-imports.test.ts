import { describe, expect, it } from 'vitest';
import { CheckpointStore, FileReadTracker } from '../src/agent/state';
import { fileTools } from '../src/tools/index';
import { isPrepared, type ToolContext } from '../src/tools/types';
import { MemoryWorkspace } from '../src/workspace/memory';

const run = async (files: Record<string, string>, args: Record<string, unknown>) => {
  const ws = new MemoryWorkspace(files);
  const ctx = { workspace: ws, signal: new AbortController().signal, files: new FileReadTracker(), checkpoints: new CheckpointStore() } as unknown as ToolContext;
  const tool = fileTools().find((t) => t.name === 'write_file')!;
  const prepared = await tool.prepare(args as never, ctx);
  const result = isPrepared(prepared) ? await prepared.run() : prepared;
  return { result, text: await ws.readFile('/src/pages/Home.tsx').catch(() => '') };
};

const PAGE = "import { Link, useNavigate } from 'react-router-dom';\n\nexport function Home() {\n  return <Link to=\"/bookings\">Bookings</Link>;\n}\n";

describe('an import from react-router-dom in a React Router 7 app (22 Nov: a release check build failed on it)', () => {
  it('comes from react-router, and the result says so', async () => {
    const { result, text } = await run({ '/package.json': JSON.stringify({ dependencies: { react: '19.0.0', 'react-router': '7.1.0' } }) }, { path: 'src/pages/Home.tsx', content: PAGE });
    expect(text).toContain("from 'react-router';");
    expect(text).not.toContain('react-router-dom');
    expect(result.content).toContain('now come from react-router');
  });

  it('is left alone where react-router-dom is installed, or React Router is not', async () => {
    const withDom = await run({ '/package.json': JSON.stringify({ dependencies: { 'react-router': '7.1.0', 'react-router-dom': '7.1.0' } }) }, { path: 'src/pages/Home.tsx', content: PAGE });
    expect(withDom.text).toContain('react-router-dom');
    const none = await run({ '/package.json': JSON.stringify({ dependencies: { react: '19.0.0' } }) }, { path: 'src/pages/Home.tsx', content: PAGE });
    expect(none.text).toContain('react-router-dom');
  });
});
