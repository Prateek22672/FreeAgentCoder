import { describe, expect, it } from 'vitest';
import { ChangeTally } from './changes';

describe('the changes so far', () => {
    it('keeps one row a file, in the order first changed, adding up its edits', () => {
        const tally = new ChangeTally();
        tally.add({ path: 'src/App.tsx', created: false, added: 10, removed: 2 }, 't1-1');
        tally.add({ path: 'src/lib/store.ts', created: true, added: 40, removed: 0 }, 't1-2');
        tally.add({ path: 'src/App.tsx', created: false, added: 3, removed: 1 }, 't1-1');
        expect(tally.rows.map((r) => [r.path, r.added, r.removed, r.edits, r.diffId])).toEqual([
            ['src/App.tsx', 13, 3, 2, 't1-1'],
            ['src/lib/store.ts', 40, 0, 1, 't1-2'],
        ]);
        expect([tally.added, tally.removed]).toEqual([53, 3]);
        expect(tally.title).toBe('2 files changed so far · 1 new');
    });

    it('names the count plainly', () => {
        const tally = new ChangeTally();
        tally.add({ path: 'index.html', created: true, added: 120, removed: 0 }, 't2-1');
        expect(tally.title).toBe('1 file changed so far');
        tally.add({ path: 'styles.css', created: true, added: 80, removed: 0 }, 't2-2');
        // Every one of them new: "· 2 new" would say nothing more.
        expect(tally.title).toBe('2 files changed so far');
    });
});
