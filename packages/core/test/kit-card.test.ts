import { describe, expect, it } from 'vitest';
import { APP_KIT_TSX } from '../src/design/appKit';
import { APP_SECTIONS_TSX } from '../src/design/appSections';
import { APP_WIDGETS_TSX } from '../src/design/appWidgets';
import { isKitFile, kitCard, kitParts } from '../src/tools/kitCard';
import { readFileTool } from '../src/tools/read';
import { FileReadTracker } from '../src/agent/state';
import { MemoryWorkspace } from '../src/workspace/memory';

describe('the kit read as its parts, not its 450 lines (the pet salon, 28 Nov: about 2M tokens of re-sent kit code)', () => {
  it('lists every part of each kit file with its props', () => {
    const ui = kitParts(APP_KIT_TSX).join('\n');
    for (const part of ['Button(', 'Card(', 'Dialog(', 'ConfirmDialog(', 'Input(', 'Select(', 'StatCard(', 'Icon(']) expect(ui, part).toContain(`- ${part}`);
    expect(kitParts(APP_WIDGETS_TSX).join('\n')).toContain('- KpiTile(');
    expect(kitParts(APP_SECTIONS_TSX).join('\n')).toContain('- FeatureRows(');
    // Far shorter than the code it stands for.
    expect(kitCard('src/components/ui.tsx', APP_KIT_TSX).length).toBeLessThan(APP_KIT_TSX.length / 3);
  });

  it('answers a read of an unchanged kit file with the card, and a changed one or a short range with the code', async () => {
    const ws = new MemoryWorkspace({ 'src/components/ui.tsx': APP_KIT_TSX, 'src/components/widgets.tsx': `${APP_WIDGETS_TSX}\nexport const extra = 1;\n` });
    const ctx = { workspace: ws, files: new FileReadTracker(), signal: new AbortController().signal } as never;
    const read = async (args: { path: string; offset?: number; limit?: number }) => {
      const prepared = await readFileTool.prepare!(args as never, ctx);
      return ('run' in prepared ? await prepared.run() : prepared).content;
    };
    expect(await read({ path: 'src/components/ui.tsx' })).toContain("is the app's kit as create_project wrote it, unchanged");
    expect(await read({ path: 'src/components/ui.tsx', offset: 40, limit: 30 })).toMatch(/^\s*40\t/m);
    expect(await read({ path: 'src/components/widgets.tsx' })).not.toContain('unchanged');
    expect(isKitFile('/x/src/components/ui.tsx', APP_KIT_TSX.replace(/\n/g, '\r\n'))).toBe(true);
  });
});
