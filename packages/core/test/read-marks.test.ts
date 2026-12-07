import { describe, expect, it } from 'vitest';
import { FileReadTracker } from '../src/agent/state';

describe('what the edit tool counts as read', () => {
    it('forgets files whose content was folded out of view, but keeps those still in view and the starter files', () => {
        const t = new FileReadTracker();
        t.markRead('/p/server/src/app.ts', 1);
        t.markRead('/p/server/src/db.ts', 2);
        t.markRead('/p/client/src/App.tsx', 3);
        t.markTrusted('/p/client/src/App.tsx');
        const gone = t.keepOnly(new Set(['/p/server/src/db.ts']));
        expect(gone).toEqual(['/p/server/src/app.ts']);
        expect(t.readMtime('/p/server/src/app.ts')).toBeUndefined();
        expect(t.readMtime('/p/server/src/db.ts')).toBe(2);
        expect(t.readMtime('/p/client/src/App.tsx')).toBe(3);
    });
});
