import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { maskSecrets } from '@/lib/events';
import { detectProvider } from '@/lib/keys';

// Made up. Google's AI Studio has made only keys of this shape since June 2026.
const NEW_GEMINI = 'AQ.Ab8RN6I-7xK9pL2mQ0vW5yZ1uX3tS4rE8qD7cB6aN5mP4oI3uY2';

describe('a new Gemini key on the site', () => {
    it('is known for Gemini when it is pasted, like an older one', () => {
        expect(detectProvider(` ${NEW_GEMINI} `)).toBe('gemini');
        expect(detectProvider('AIzaSyA-an-older-key-000000000')).toBe('gemini');
        expect(detectProvider('gsk_abc')).toBe('groq');
    });

    it('is not written into the event log', () => {
        expect(maskSecrets(`Gemini refused ${NEW_GEMINI} (400)`)).not.toContain('Ab8RN6I');
    });
});
