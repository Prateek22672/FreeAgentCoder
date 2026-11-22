import { describe, expect, it } from 'vitest';
import { redact } from './errorLog';

describe('masking credentials in logs and reports', () => {
    it('masks a real Basic or Bearer credential', () => {
        expect(redact('Authorization: Basic dXNlcjpwYXNzd29yZA==')).toBe('Authorization: Basic [redacted]');
        expect(redact('Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.e30.abc123')).toBe('Authorization: Bearer [redacted]');
    });

    it('leaves words after "Basic" alone (22 Nov: a salon service "Basic Bath" read as "Basic [redacted]")', () => {
        expect(redact('No field "Basic Bath". Fields: Basic Grooming Package')).toBe('No field "Basic Bath". Fields: Basic Grooming Package');
        expect(redact('the Bearer bonds')).toBe('the Bearer bonds');
    });
});
