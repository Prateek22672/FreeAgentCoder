import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { mayNotify } from '../notify/attention';
import { soundsOn, sweepScript } from './guard';

describe('the silent guard (the owner, 29 Nov: one repeating glitch and a person deletes the product)', () => {
    it('lets one system notification through every 90 seconds, and never the same one twice in ten minutes', () => {
        const t = 1_000_000_000;
        expect(mayNotify('FreeAgentCoder: Done', 'Make a tuition app', t)).toBe(true);
        expect(mayNotify('FreeAgentCoder: Paused', 'Make a tuition app', t + 5_000)).toBe(false);
        expect(mayNotify('FreeAgentCoder: Paused', 'Make a tuition app', t + 91_000)).toBe(true);
        expect(mayNotify('FreeAgentCoder: Done', 'Make a tuition app', t + 200_000)).toBe(false);
        expect(mayNotify('FreeAgentCoder: Done', 'Make a tuition app', t + 11 * 60_000)).toBe(true);
    });

    it('knows when VS Code itself is set to play its sounds', () => {
        expect(soundsOn({ accessibilitySupport: 'on' })).toBe(true);
        expect(soundsOn({ accessibilitySupport: 'on', volume: 0 })).toBe(false);
        expect(soundsOn({ accessibilitySupport: 'auto', volume: 70 })).toBe(false);
    });

    it('stops only our own browsers, the main process of each, past their age', () => {
        const script = sweepScript(10);
        for (const profile of ['fac-page-', 'fac-read-', 'fac-test-']) {
            expect(script).toContain(`*${profile}*`);
        }
        expect(script).toContain("-notlike '*--type=*'");
        expect(script).toContain('AddMinutes(-10)');
        expect(script).toContain('/T /F');
    });

    it.skipIf(process.platform !== 'win32')('is a script PowerShell can read (parsed only: nothing runs)', () => {
        const out = execFileSync(
            'powershell.exe',
            ['-NoProfile', '-NonInteractive', '-Command', '$e = $null; [void][System.Management.Automation.Language.Parser]::ParseInput($env:S, [ref]$null, [ref]$e); if ($e.Count) { $e | % { $_.Message } } else { "parses" }'],
            { env: { ...process.env, S: sweepScript(10) }, encoding: 'utf8' },
        );
        expect(out.trim()).toBe('parses');
    });
});
