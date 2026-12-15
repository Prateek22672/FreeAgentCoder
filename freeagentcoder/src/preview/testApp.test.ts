import { describe, expect, it, vi } from 'vitest';
import { testAppTool, type PagePreviews } from './pages';

describe('test_app at an address nothing serves', () => {
    it('says nothing answers, and does not report the app as broken', async () => {
        const pressTestUrl = vi.fn();
        const tool = testAppTool({ pressTestUrl } as unknown as PagePreviews, () => {});
        // Port 9 (discard) has no web server.
        const prepared = await tool.prepare({ url: 'http://localhost:9/' }, { signal: new AbortController().signal } as never);
        const result = 'run' in prepared ? await prepared.run() : prepared;
        expect(result.content).toContain('Nothing answers at http://localhost:9/');
        expect(result.summary ?? '').not.toMatch(/problems?$/);
        expect(pressTestUrl).not.toHaveBeenCalled();
    });
});
