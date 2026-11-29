import { describe, expect, it } from 'vitest';
import { notifyCommand } from '../notify/attention';
import { estimate, estimateKind, estimateNote, rememberTask, type PastTask } from './estimate';

const NOW = Date.UTC(2026, 9, 24, 12);
const MIN = 60_000;
const task = (kind: string, minutes: number, daysAgo = 1): PastTask => ({ kind, ms: minutes * MIN, at: NOW - daysAgo * 24 * 60 * MIN });

describe('how long a task will take', () => {
    it('uses typical times until the person has three of that kind, then their own', () => {
        expect(estimateKind('build', 'Build a full-stack notes app with sign-in')).toBe('build-fullstack');
        expect(estimateKind('build', 'make a landing page for my bakery')).toBe('build');
        expect(estimate('build-fullstack', [], NOW)).toEqual({ low: 10, high: 20, basis: 'typical' });
        const mine = [task('fix', 4), task('fix', 6), task('fix', 9), task('fix', 30, 90), task('build', 40)];
        expect(estimate('fix', mine, NOW)).toEqual({ low: 4, high: 6, basis: 'yours', count: 3 });
    });

    it("reads the owner's front-end brief as a long build, not a document or a full-stack app (21 Nov: it said 2 to 10 minutes for 18)", () => {
        const brief =
            'Hello bro, I want a single page website. No backend, no database, no authentication, no nothing. Simple front-end page on React. ' +
            'Inventory of seven items with a search bar, billing with a cart, a small bill and a PDF sent to the customer on WhatsApp, pricing with margins and discounts. '.repeat(10) +
            'After receiving the complete requirements and finalizing the deal, we will build the entire full-stack application with backend server and everything.';
        expect(estimateKind('documents', brief)).toBe('build-large');
        expect(estimateKind('build', brief)).toBe('build-large');
        expect(estimate('build-large', [], NOW)).toEqual({ low: 12, high: 25, basis: 'typical' });
        // A real document stays a document; a short app request stays a build.
        expect(estimateKind('documents', 'Make a PDF report of last month’s sales')).toBe('documents');
        expect(estimateKind('build', 'make a habit tracker')).toBe('build');
        // A long brief may say up to 25 minutes, like a full-stack build.
        const mine = [task('build-large', 16), task('build-large', 18), task('build-large', 22)];
        expect(estimate('build-large', mine, NOW)).toEqual({ low: 13, high: 18, basis: 'yours', count: 3 });
    });

    it('reads an upgrade that asks for many features as a big build (22 Nov: about thirty asks were told "2 to 8 minutes")', () => {
        const upgrade =
            'Upgrade the existing jewellery application into a polished billing system. Rename the application to Demo. Improve the UI with a clean royal-blue and white theme, responsive layouts, no emojis or product images, and simple navigation. ' +
            'Improve billing with editable product prices and quantities, percentage/fixed discounts, GST, automatic totals, editable amount received, invoice generation and PDF preview. ' +
            'Add an invoice register with WhatsApp sharing, email sharing, bulk email preparation and customer invoice links. Add a return workflow that validates the original invoice, restores inventory and records refunds through cash or UPI. ' +
            'Improve inventory management, dashboard analytics and activity logs. Keep the code clean, modular and properly formatted.';
        expect(estimateKind('change', upgrade)).toBe('build-large');
        expect(estimateKind('build', upgrade)).toBe('build-large');
        // A small change stays small.
        expect(estimateKind('change', 'Rename the app to Demo and make the header royal blue.')).toBe('change');
        expect(estimateKind('build', 'a todo app with add, edit and delete')).toBe('build');
    });

    it('never says more than 15 minutes, or 25 for a full-stack build', () => {
        // Builds that ran long over several Continues made "about 30 to 60 minutes", a reason to give up before starting.
        const long = [task('build-fullstack', 30), task('build-fullstack', 45), task('build-fullstack', 60)];
        expect(estimate('build-fullstack', long, NOW)).toEqual({ low: 19, high: 25, basis: 'yours', count: 3, real: 45 });
        expect(estimate('fix', [task('fix', 20), task('fix', 35), task('fix', 50)], NOW)).toEqual({ low: 11, high: 15, basis: 'yours', count: 3, real: 35 });
    });

    it('says nothing for quick answers', () => {
        expect(estimate('question', [], NOW)).toBeUndefined();
        expect(estimate('explain', [], NOW)).toBeUndefined();
        expect(estimate('quick', [task('quick', 1), task('quick', 1), task('quick', 2)], NOW)).toBeUndefined();
    });

    it('writes the note, and keeps the last 100 tasks', () => {
        expect(estimateNote('build-fullstack', [], NOW, true)).toBe(
            'Estimate: about 10 to 20 minutes (typical for full-stack builds). You can work in another window: FreeAgentCoder notifies you if it needs you and when it is done.',
        );
        expect(estimateNote('fix', [task('fix', 4), task('fix', 6), task('fix', 9)], NOW, false)).toBe('Estimate: about 4 to 6 minutes (based on your last 3 fixes).');
        let past: PastTask[] = [];
        for (let i = 0; i < 105; i++) {
            past = rememberTask(past, task('fix', i));
        }
        expect(past).toHaveLength(100);
        expect(past[0]!.ms).toBe(5 * MIN);
    });
});

describe('a notification when the person is in another window', () => {
    it('passes the words through the environment on Windows, and quotes them on macOS', () => {
        const win = notifyCommand('win32', 'Waiting for you', 'Run "npm install"? $(rm -rf /)')!;
        expect(win.file).toBe('powershell.exe');
        expect(win.args.join(' ')).not.toContain('npm install');
        // Silent unless a sound is asked for (the owner, 29 Nov: "no more annoying sounds").
        expect(win.env).toEqual({ FAC_TITLE: 'Waiting for you', FAC_BODY: 'Run "npm install"? $(rm -rf /)', FAC_SOUND: 'silent' });
        expect(notifyCommand('darwin', 'Done', 'Say "hi"')!.args[1]).toBe('display notification "Say \\"hi\\"" with title "Done"');
        expect(notifyCommand('darwin', 'Done', 'Say "hi"', 'soft')!.args[1]).toBe('display notification "Say \\"hi\\"" with title "Done" sound name "Glass"');
        expect(notifyCommand('linux', 'Done', 'ok')!.args).toEqual(['--app-name=FreeAgentCoder', 'Done', 'ok']);
        expect(notifyCommand('aix', 'Done', 'ok')).toBeUndefined();
    });
});
