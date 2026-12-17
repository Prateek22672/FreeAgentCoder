/**
 * The friendly line under a long task's status: what is going on and roughly how long is left, said the way a teammate
 * would. Silent for the first 90 seconds; after that it changes once a minute, never every second. How far the plan has
 * got is not said here: the plan in the chat, or its bar, says that once (the redesign brief, 17 Dec: "2 of 4 steps
 * done" stood right above "Step 3 of 4"). When there is a time left, it is the one the island says too (taskTime.ts).
 */

import { estimateLeft, MOST_MINUTES, MOST_MINUTES_BIG, onLastStep, type PlanProgress, reliableLeft } from './taskTime';

export { estimateLeft, MOST_MINUTES, MOST_MINUTES_BIG };
export type Progress = PlanProgress;

const MINUTE = 60_000;

function minutes(ms: number): string {
    const m = Math.max(1, Math.round(ms / MINUTE));
    return m === 1 ? 'about a minute' : m <= 3 ? `about ${m} minutes` : `around ${m} minutes`;
}

export function patienceNote(elapsedMs: number, progress: Progress): string | undefined {
    if (elapsedMs < 90_000) {
        return undefined;
    }
    const minute = Math.floor(elapsedMs / MINUTE);
    const pick = (lines: string[]) => lines[minute % lines.length];
    // The last step of a build is checking that it all works, the longest one: an average of the others said "Give
    // me about a minute more" for ten minutes (the desk upgrade, 9 Dec). It is said without a number.
    if (onLastStep(progress)) {
        return pick(['The last step is checking that it all works, which can take a few minutes.', 'Now testing it properly before I call it done.']);
    }
    const guess = estimateLeft(elapsedMs, progress);
    const left = reliableLeft(elapsedMs, progress);
    if (guess !== undefined && left === undefined) {
        // Longer than is worth a number: that it is moving, without one.
        return pick(['Moving along steadily, one step at a time.', 'Making progress. Still on it.', 'Steady progress, and the rest is on its way.']);
    }
    if (left !== undefined) {
        return pick([`Still going, ${minutes(left)} left, I think.`, `Making progress. Give me ${minutes(left)} more.`, `Hang tight, ${minutes(left)} to go.`]);
    }
    if (elapsedMs >= 12 * MINUTE) {
        return pick([
            'Sorry, this one is taking a while. It’s a big job, but I’m still on it.',
            'Thanks for hanging in there. Still working through it, and I’ll tell you the moment it’s done.',
        ]);
    }
    return pick(['Still on it! Bigger tasks take a few minutes.', 'Still working, sorry for the wait. Checking things properly takes a moment.', 'Still going. Feel free to grab a coffee.']);
}
