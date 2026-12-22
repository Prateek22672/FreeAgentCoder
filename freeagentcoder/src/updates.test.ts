import { describe, expect, it, vi } from 'vitest';
vi.mock('vscode', () => ({}));
import { availableCard, installedCard, installKind, isNewer, rateCard, startedWith, welcomeNews } from './updates';

describe('installKind', () => {
    it('is new on the first install and on a reinstall of the same version', () => {
        expect(installKind(1_000, undefined, '0.4.2', undefined)).toBe('new');
        expect(installKind(2_000, 1_000, '0.4.2', '0.4.2')).toBe('new');
    });

    it('is an update when the version changed, and nothing when it is the same install', () => {
        expect(installKind(2_000, 1_000, '0.4.2', '0.4.1')).toBe('update');
        expect(installKind(1_000, 1_000, '0.4.2', '0.4.2')).toBe('same');
        expect(installKind(1_000, 1_000, '0.4.2', '0.4.1')).toBe('same');
    });

    it('treats an update from 0.4.0, which never recorded its install time, as an update', () => {
        // 0.4.0 stored only the version it last ran; the install time arrived in 0.4.2.
        expect(installKind(5_000, undefined, '0.5.1', '0.4.0')).toBe('update');
    });
});

describe('isNewer', () => {
    it('compares versions part by part', () => {
        expect(isNewer('0.4.1', '0.4.0')).toBe(true);
        expect(isNewer('0.10.0', '0.9.9')).toBe(true);
        expect(isNewer('0.4.0', '0.4.0')).toBe(false);
        expect(isNewer('0.3.0', '0.4.0')).toBe(false);
    });
});

describe('the update card', () => {
    const NOW = Date.UTC(2026, 9, 25);
    const DAY = 24 * 60 * 60 * 1000;

    it('says a newer version is out until it is installed or dismissed', () => {
        expect(availableCard('0.6.6', '0.6.5', undefined)).toEqual({
            kind: 'available',
            version: '0.6.6',
            current: '0.6.5',
            text: 'It fixes issues and makes tasks faster and steadier. You have 0.6.5.',
        });
        expect(availableCard('0.6.5', '0.6.5', undefined)).toBeUndefined();
        expect(availableCard('0.6.6', '0.6.5', 'available:0.6.6')).toBeUndefined();
        // Dismissing 0.6.6 does not hide 0.6.7.
        expect(availableCard('0.6.7', '0.6.5', 'available:0.6.6')?.version).toBe('0.6.7');
        expect(availableCard('unknown', '0.6.5', undefined)).toBeUndefined();
    });

    it('says what is new in the version just installed, for a week or until dismissed', () => {
        const card = installedCard({ version: '0.6.5', at: NOW - DAY }, '0.6.5', undefined, NOW);
        expect(card).toMatchObject({ kind: 'installed', version: '0.6.5' });
        expect(card!.text).toMatch(/^Full-stack apps start with working sign-in/);
        expect(installedCard({ version: '0.6.5', at: NOW - 8 * DAY }, '0.6.5', undefined, NOW)).toBeUndefined();
        expect(installedCard({ version: '0.6.5', at: NOW }, '0.6.5', 'installed:0.6.5', NOW)).toBeUndefined();
        expect(installedCard({ version: '0.6.4', at: NOW }, '0.6.5', undefined, NOW)).toBeUndefined();
        expect(installedCard(undefined, '0.6.5', undefined, NOW)).toBeUndefined();
    });
});

describe('the rating card', () => {
    it('asks only after three tasks that helped', () => {
        expect(rateCard(undefined, '0.6.7')).toBeUndefined();
        expect(rateCard({ good: 2, asks: 0 }, '0.6.7')).toBeUndefined();
        expect(rateCard({ good: 3, asks: 0 }, '0.6.7')).toMatchObject({ kind: 'rate', version: '0.6.7' });
    });

    it('waits twelve more good tasks after "Not now", asks twice at most, and never again once rated', () => {
        expect(rateCard({ good: 10, asks: 1, putOffAt: 3 }, '0.6.7')).toBeUndefined();
        expect(rateCard({ good: 15, asks: 1, putOffAt: 3 }, '0.6.7')?.kind).toBe('rate');
        expect(rateCard({ good: 40, asks: 2, putOffAt: 15 }, '0.6.7')).toBeUndefined();
        expect(rateCard({ good: 40, asks: 1, done: true }, '0.6.7')).toBeUndefined();
    });
});

describe('what is new in 0.6.8', () => {
    it('leads with one headline, then a short list the card shows under it', () => {
        const lines = installedCard({ version: '0.6.8', at: 1_000 }, '0.6.8', undefined, 2_000)!.text.split('\n');
        expect(lines[0]).toMatch(/^Our biggest upgrade yet\. A full-stack app with sign-in and a database/);
        expect(lines.length).toBeLessThanOrEqual(8);
        expect(lines.at(-1)).toBe('Your keys, chats and settings are kept.');
        // Short enough to read in a side bar at a glance.
        for (const line of lines) {
            expect(line.length, line).toBeLessThanOrEqual(200);
        }
    });
});

describe('the welcome popup after an update', () => {
    it('shows the same news as the card: its headline, then three points at most, without the line about keys', () => {
        const news = welcomeNews('0.6.8');
        expect(news[0]).toMatch(/^Our biggest upgrade yet\./);
        expect(news.length).toBe(4);
        expect(news).not.toContain('Your keys, chats and settings are kept.');
        expect(welcomeNews('0.6.7')).toEqual([expect.stringMatching(/^A bigger free trial/)]);
        expect(welcomeNews('9.9.9')).toEqual([]);
    });
});

describe('what is new in 0.6.7', () => {
    it('tells people the free trial is bigger and to add their own keys', () => {
        const card = installedCard({ version: '0.6.7', at: 1_000 }, '0.6.7', undefined, 2_000);
        expect(card?.text).toMatch(/^A bigger free trial/);
        expect(card?.text).toContain('Settings → API Keys');
    });
});

describe('a fresh install of 0.7.1', () => {
    it('is welcomed, not told what is new, until it updates', () => {
        const state = { get: (key: string) => (key === 'freeagentcoder.firstVersion' ? '0.7.1' : undefined) as never };
        expect(startedWith(state, '0.7.1')).toBe(true);
        expect(startedWith(state, '0.7.2')).toBe(false);
        expect(startedWith({ get: () => undefined }, '0.7.1')).toBe(false);
    });

    it('has a note of its own for people who update', () => {
        expect(welcomeNews('0.7.1')).toHaveLength(4);
    });
});
