import { describe, expect, it } from 'vitest';
import { desktopOs } from '../lib/desktopOs';

// The testers page marks the Fyx download for the visitor's computer, from what their browser says (30 Nov 2026).
describe('desktopOs', () => {
    it('knows Windows, Mac and Linux from real browsers', () => {
        expect(desktopOs('Windows Win32 Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0')).toBe('win');
        expect(desktopOs('macOS MacIntel Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15')).toBe('mac');
        expect(desktopOs(' MacIntel Mozilla/5.0 (Macintosh; Intel Mac OS X 14.6; rv:132.0) Gecko/20100101 Firefox/132.0')).toBe('mac');
        expect(desktopOs('Linux Linux x86_64 Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36')).toBe('linux');
        expect(desktopOs(' Linux x86_64 Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0')).toBe('linux');
    });

    it('marks nothing on a phone, a tablet or a Chromebook', () => {
        expect(desktopOs('Android Linux armv81 Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36')).toBeNull();
        expect(desktopOs(' iPhone Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148')).toBeNull();
        expect(desktopOs('Chrome OS Linux x86_64 Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36')).toBeNull();
        expect(desktopOs('')).toBeNull();
    });
});
