import { describe, expect, it } from 'vitest';
import { kitIconNote } from '../src/util/kitIcons';
import { iconSource } from '../src/design/deskFrame';
import { MemoryWorkspace } from '../src/workspace/memory';

/** The pet salon's home page (8 Dec) asked the kit's Icon for "heart" and "calendar-plus", and showed dots. */
const UI = `import type { ReactNode } from 'react';\n${iconSource()}`;

describe("icons the kit's Icon does not have", () => {
  it('names them, with the icons it does have, when a page is written', async () => {
    const ws = new MemoryWorkspace({ '/package.json': '{}', '/src/components/ui.tsx': UI });
    const page = `export function Home() {\n  return <><Icon name="heart" className="size-7" /><Button icon="star">Rate</Button><Button icon="plus">Add</Button></>;\n}\n`;
    const note = await kitIconNote(ws, ws.resolve('src/pages/Home.tsx'), page);
    expect(note).toContain('The kit\'s Icon has no "heart", "star", so they show as a plain dot.');
    expect(note).toContain('Its icons: dashboard, inventory');
    expect(note).not.toContain('"plus"');
  });

  it('lets through a name the kit draws without its ending, and pages without the kit', async () => {
    const ws = new MemoryWorkspace({ '/package.json': '{}', '/src/components/ui.tsx': UI });
    const page = `export const Home = () => <Button icon="calendar-plus">Book</Button>;\n`;
    expect(await kitIconNote(ws, ws.resolve('src/pages/Home.tsx'), page)).toBe('');
    const bare = new MemoryWorkspace({ '/package.json': '{}' });
    expect(await kitIconNote(bare, bare.resolve('src/pages/Home.tsx'), '<Icon name="heart" />')).toBe('');
  });

  it("is what the kit's Icon does: an unknown name is tried without its ending first", () => {
    expect(UI).toContain("known[name.replace(/-[^-]+$/, '')]");
  });
});
