import { describe, expect, it } from 'vitest';
import { endedHow, type IslandState, islandView, liveOf } from './islandView';

const MIN = 60_000;
const NOW = Date.UTC(2026, 11, 17, 9, 30);
const state = (over: Partial<IslandState>): IslandState => ({
    live: { kind: 'idle' },
    task: 'Make a bookings desk for a dental clinic',
    startedAt: NOW - 4 * MIN,
    endedAt: 0,
    big: false,
    starting: false,
    hello: false,
    fyx: { installed: false, running: false, beside: false, out: false },
    now: NOW,
    ...over,
});
const ids = (s: Partial<IslandState>) => islandView(state(s)).actions.map((a) => a.id);

describe('the island at work', () => {
    it('with no plan yet: runs round, says Working, and gives the time as time so far', () => {
        const view = islandView(state({ live: { kind: 'working', done: 0, total: 0 }, doing: 'Reading src/App.tsx…' }));
        expect(view).toMatchObject({ kind: 'working', spin: true, pct: 0, label: 'Working', line: 'Reading src/App.tsx…', meta: '4 min so far', progress: true });
        expect(ids({ live: { kind: 'working', done: 0, total: 0 } })).toEqual(['showWork']);
    });

    it('with a plan: the step, a share from its steps only, and what it is doing under it', () => {
        const view = islandView(state({ live: { kind: 'working', done: 1, total: 4, now: 'Bookings page' }, doing: 'Editing src/Bookings.tsx…' }));
        expect(view).toMatchObject({ spin: false, pct: 25, label: 'Step 2 of 4', line: 'Step 2 of 4: Bookings page', doing: 'Editing src/Bookings.tsx…', meta: '4 min so far' });
    });

    it('says a time left only when the plan’s pace backs it, and the same one the chat says', () => {
        // 2 of 5 done in 4 minutes: 6 more.
        const view = islandView(state({ live: { kind: 'working', done: 2, total: 5 } }));
        expect(view.label).toBe('3/5 · ~6m left');
        expect(view.meta).toBe('4 min so far · about 6 min left');
        // Only the last step, the checking, is left: no number.
        expect(islandView(state({ live: { kind: 'working', done: 4, total: 5 } }))).toMatchObject({ label: 'Step 5 of 5', meta: '4 min so far' });
        // A continued part does not count the steps done before its pause.
        expect(islandView(state({ live: { kind: 'working', done: 3, total: 5, from: 3 } })).meta).toBe('4 min so far');
        // Every step checked, still running: no step past the last.
        expect(islandView(state({ live: { kind: 'working', done: 4, total: 4 } }))).toMatchObject({ label: 'Wrapping up', pct: 100 });
    });

    it('never shows a percentage or a bare number of minutes', () => {
        for (const live of [{ kind: 'working', done: 0, total: 0 }, { kind: 'working', done: 2, total: 5 }, { kind: 'working', done: 1, total: 3 }] as const) {
            for (const startedAt of [NOW - 20_000, NOW - 3 * MIN, NOW - 70 * MIN]) {
                const view = islandView(state({ live, startedAt }));
                for (const text of [view.label, view.line, view.meta]) {
                    expect(text).not.toMatch(/%/);
                    // Minutes always say what they are: "4 min so far", "~6m left".
                    expect(text).not.toMatch(/\d+ ?(?:min|m)\b(?! (?:so far|left|ago))/);
                }
            }
        }
    });
});

describe('the island when the task needs you or ends', () => {
    it('needs your OK: says so and offers to show it', () => {
        const view = islandView(state({ live: { kind: 'waiting' } }));
        expect(view).toMatchObject({ label: 'Needs your OK', title: 'Your OK is needed', progress: false });
        expect(view.actions[0]).toMatchObject({ id: 'showApproval', primary: true });
    });

    it('says Done only for a finished task', () => {
        const view = islandView(state({ live: { kind: 'done' }, endedAt: NOW }));
        expect(view).toMatchObject({ label: 'Done', pct: 100, line: 'Done in 4 min. See it in the chat.' });
    });

    it('a pause offers Continue, or Continue now when it will pick itself up', () => {
        const paused = islandView(state({ live: { kind: 'ended', why: 'paused' }, endedAt: NOW }));
        expect(paused).toMatchObject({ label: 'Paused', why: 'paused', line: 'Paused after 4 min. Continue picks it up where it stopped.' });
        expect(paused.actions.map((a) => [a.id, a.label])).toEqual([
            ['continue', 'Continue'],
            ['showEnd', 'Show in chat'],
        ]);
        const later = islandView(state({ live: { kind: 'ended', why: 'paused' }, endedAt: NOW, resumeAt: NOW + 30 * MIN }));
        expect(later.line).toMatch(/^Paused after 4 min\. It picks up again by itself at /);
        expect(later.actions[0]).toMatchObject({ id: 'resume', label: 'Continue now' });
    });

    it('a failure offers Try again and why; a Stop offers nothing to restart', () => {
        const failed = islandView(state({ live: { kind: 'ended', why: 'failed' }, endedAt: NOW }));
        expect(failed).toMatchObject({ label: 'Not finished', why: 'failed' });
        expect(failed.actions.map((a) => [a.id, a.label])).toEqual([
            ['continue', 'Try again'],
            ['showEnd', 'See why'],
        ]);
        expect(ids({ live: { kind: 'ended', why: 'stopped' }, endedAt: NOW })).toEqual(['showEnd']);
        expect(islandView(state({ live: { kind: 'ended', why: 'stopped' }, endedAt: NOW })).label).toBe('Stopped');
    });

    it('once Continue is pressed, it cannot be pressed twice', () => {
        const view = islandView(state({ live: { kind: 'ended', why: 'failed' }, endedAt: NOW, starting: true }));
        expect(view.actions[0]).toMatchObject({ label: 'Starting…', disabled: true });
    });

    it('afterwards, says how the last task ended and when', () => {
        expect(islandView(state({ endedAt: NOW - 3 * MIN })).label).toBe('Done 3m ago');
        expect(islandView(state({ endedAt: NOW - 3 * MIN, lastEnd: 'stopped' })).label).toBe('Stopped 3m ago');
        expect(islandView(state({ endedAt: NOW - 3 * MIN, lastEnd: 'failed' }))).toMatchObject({ label: 'Not finished', line: 'Did not finish, 3 min ago. The chat says why.' });
        expect(islandView(state({ endedAt: NOW - 120 * MIN, lastEnd: 'paused' }))).toMatchObject({ label: 'Paused 2h ago', line: 'Paused 2 h ago. Continue it in the chat.' });
    });

    it('with no task yet, says so plainly instead of "Start a task", which is not a button', () => {
        expect(islandView(state({ startedAt: 0 }))).toMatchObject({ label: 'No task yet', title: 'Fyx', progress: false });
        expect(ids({ startedAt: 0, fyx: { installed: false, running: false, beside: false, out: true } })).toEqual(['getFyx', 'card']);
    });
});

describe('how a task ended', () => {
    it('maps the end reason, and a task that built nothing is not finished', () => {
        expect(endedHow('completed')).toBeUndefined();
        expect(endedHow('completed', true)).toBe('failed');
        expect(endedHow('budget')).toBe('paused');
        expect(endedHow('max_steps')).toBe('paused');
        expect(endedHow('aborted')).toBe('stopped');
        expect(endedHow('error')).toBe('failed');
        // Paused with nothing built yet is still a pause: Continue is what helps.
        expect(endedHow('budget', true)).toBe('paused');
    });

    it('counts a plan, with the step at work and where a continued part began', () => {
        expect(liveOf([{ status: 'completed' }, { status: 'in_progress', content: 'Bookings page' }, { status: 'pending' }], 1)).toEqual({ kind: 'working', done: 1, total: 3, from: 1, now: 'Bookings page' });
    });
});

describe('Try Fyx', () => {
    const tries = [
        { label: 'What’s running on this computer?', prompt: "What's running on this computer?" },
        { label: 'What changed in this project?', prompt: 'What changed in this project?' },
    ];
    const fresh = { task: '', startedAt: 0, endedAt: 0 };

    it('on a fresh page without Fyx: the pill says Try Fyx and, open, offers each small job', () => {
        const view = islandView(state({ ...fresh, trial: { tries, stage: 'offer' } }));
        expect(view).toMatchObject({ label: 'Try Fyx', title: 'Hi, I’m Fyx', tryOffer: true });
        expect(view.line).toContain('no AI');
        expect(view.actions.map((a) => [a.id, a.prompt])).toEqual(tries.map((t) => ['try', t.prompt]));
    });

    it('the hello offers the tries too', () => {
        const view = islandView(state({ ...fresh, hello: true, trial: { tries, stage: 'offer' } }));
        expect(view.title).toBe('Hi, I’m Fyx');
        expect(view.actions.every((a) => a.id === 'try')).toBe(true);
    });

    it('not offered with Fyx installed, after a task, once tried, or with nothing to try', () => {
        expect(islandView(state({ ...fresh, fyx: { installed: true, running: true, beside: false, out: false }, trial: { tries, stage: 'offer' } })).tryOffer).toBe(false);
        expect(islandView(state({ endedAt: NOW - 3 * MIN, trial: { tries, stage: 'offer' } }))).toMatchObject({ tryOffer: false, label: 'Done 3m ago' });
        expect(islandView(state({ ...fresh, trial: { tries, stage: 'over' } }))).toMatchObject({ tryOffer: false, label: 'No task yet' });
        expect(islandView(state({ ...fresh, trial: { tries: [], stage: 'offer' } })).tryOffer).toBe(false);
    });

    it('a try that finished: its time, no AI, and one ask, Tell me when it’s out', () => {
        const view = islandView(state({ live: { kind: 'done' }, endedAt: NOW, trial: { tries, stage: 'invite', took: 420 } }));
        expect(view.title).toBe('Done in 0.4 s, with no AI');
        expect(view.line).toContain('Free, coming soon.');
        expect(view.actions.map((a) => [a.id, a.label])).toEqual([
            ['notify', 'Tell me when it’s out'],
            ['notNow', 'Not now'],
        ]);
        // Still there once the pill goes quiet, until it is answered.
        expect(islandView(state({ endedAt: NOW - MIN, trial: { tries, stage: 'invite', took: 420 } })).actions[0]?.id).toBe('notify');
    });

    it('once Fyx is out, the ask is Get Fyx', () => {
        const view = islandView(state({ live: { kind: 'done' }, endedAt: NOW, fyx: { installed: false, running: false, beside: false, out: true }, trial: { tries, stage: 'invite', took: 12_300 } }));
        expect(view.title).toBe('Done in 12 s, with no AI');
        expect(view.actions.map((a) => a.id)).toEqual(['getFyx', 'notNow']);
    });

    it('asked to hear: a thank-you, then the day Fyx is out the hello says so with Get Fyx', () => {
        expect(islandView(state({ live: { kind: 'done' }, endedAt: NOW, trial: { tries, stage: 'thanks' } }))).toMatchObject({ title: 'Got it' });
        const out = islandView(state({ ...fresh, hello: true, fyx: { installed: false, running: false, beside: false, out: true }, trial: { tries, stage: 'over', toldOut: true } }));
        expect(out.line).toContain('Fyx is out, as you asked');
        expect(out.actions[0]?.id).toBe('getFyx');
    });
});
