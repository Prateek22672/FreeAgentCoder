import { describe, expect, it } from 'vitest';
import { FYX_TEASER_DAYS, localDay, showFyxTeaser, teaserSeenOn, type FyxTeaserState } from './fyxTeaser';

const windows: FyxTeaserState = { dismissed: false, days: [], today: '2026-11-08', platform: 'win32', remote: undefined, web: false };
const fiveDays = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'];

describe('the Fyx teaser on the home screen', () => {
    it('shows on a desktop VS Code on Windows or a Mac', () => {
        expect(showFyxTeaser(windows)).toBe(true);
        expect(showFyxTeaser({ ...windows, platform: 'darwin' })).toBe(true);
    });

    it('stays all day however often the home screen is opened, for five days, then goes by itself', () => {
        let days: string[] = [];
        for (let visit = 0; visit < 30; visit++) {
            days = teaserSeenOn(days, '2026-11-08');
        }
        expect(days).toEqual(['2026-11-08']);
        expect(showFyxTeaser({ ...windows, days: fiveDays.slice(0, FYX_TEASER_DAYS - 1) })).toBe(true);
        expect(showFyxTeaser({ ...windows, days: fiveDays, today: '2026-11-05' })).toBe(true);
        expect(showFyxTeaser({ ...windows, days: fiveDays, today: '2026-11-06' })).toBe(false);
    });

    it('goes at once when dismissed', () => {
        expect(showFyxTeaser({ ...windows, dismissed: true })).toBe(false);
    });

    it('never promises Fyx where it cannot run: Linux, remote windows, the browser', () => {
        expect(showFyxTeaser({ ...windows, platform: 'linux' })).toBe(false);
        for (const remote of ['ssh-remote', 'wsl', 'dev-container', 'codespaces']) {
            expect(showFyxTeaser({ ...windows, remote }), remote).toBe(false);
        }
        expect(showFyxTeaser({ ...windows, web: true })).toBe(false);
    });

    it('counts days on this computer’s calendar', () => {
        expect(localDay(new Date(2026, 10, 8, 23, 59))).toBe('2026-11-08');
    });
});
