/**
 * The friendly line under a long task's status: what is going on and roughly
 * how long is left, said the way a teammate would. Silent for the first 90
 * seconds; after that it changes once a minute, never every second.
 */

export interface Progress {
    done: number;
    total: number;
    /** A big build (its estimate went past 15 minutes): time left is said up to 25 minutes instead of 15. */
    big?: boolean;
}

const MINUTE = 60_000;

/**
 * The most minutes ever said: 15, or 25 for a big build. "1 of 8 steps done. Hang tight, around 41 minutes to go."
 * read as a reason to close the panel and try something else, though the task finished well inside that.
 */
export const MOST_MINUTES = 15;
export const MOST_MINUTES_BIG = 25;

function minutes(ms: number): string {
    const m = Math.max(1, Math.round(ms / MINUTE));
    return m === 1 ? 'about a minute' : m <= 3 ? `about ${m} minutes` : `around ${m} minutes`;
}

/**
 * Time left from the plan so far: the average step time times the steps left. Unknown until two steps are done: the
 * first holds the setup (installs, the starter), and a guess from it alone made a 19-minute task read as 41.
 */
export function estimateLeft(elapsedMs: number, progress: Progress): number | undefined {
    if (progress.total < 2 || progress.done < 2 || progress.done >= progress.total) {
        return undefined;
    }
    return (elapsedMs / progress.done) * (progress.total - progress.done);
}

export function patienceNote(elapsedMs: number, progress: Progress): string | undefined {
    if (elapsedMs < 90_000) {
        return undefined;
    }
    const minute = Math.floor(elapsedMs / MINUTE);
    const guess = estimateLeft(elapsedMs, progress);
    const most = (progress.big ? MOST_MINUTES_BIG : MOST_MINUTES) * MINUTE;
    const left = guess !== undefined && guess <= most ? guess : undefined;
    const steps = progress.total ? `${progress.done} of ${progress.total} steps done` : '';
    // The last step of a build is checking that it all works, the longest one: an average of the others said "Give
    // me about a minute more" for ten minutes (the desk upgrade, 9 Dec). It is said without a number.
    if (progress.total >= 2 && progress.done === progress.total - 1) {
        const lines = [`${steps}. The last one is checking that it all works, which can take a few minutes.`, `${steps}. Now testing it properly before I call it done.`];
        return lines[minute % lines.length];
    }
    if (guess !== undefined && left === undefined) {
        // Longer than is worth a number: how far it is, without one.
        const lines = [`${steps}. Moving along steadily, one step at a time.`, `Making progress: ${steps}. Still on it.`, `${steps}, and the rest is on its way.`];
        return lines[minute % lines.length];
    }
    if (left !== undefined) {
        const lines = [
            `Still going! ${steps}, ${minutes(left)} left, I think.`,
            `Making progress: ${steps}. Give me ${minutes(left)} more.`,
            `${steps}. Hang tight, ${minutes(left)} to go.`,
        ];
        return lines[minute % lines.length];
    }
    if (elapsedMs >= 12 * MINUTE) {
        const lines = [
            'Sorry, this one is taking a while. It’s a big job, but I’m still on it.',
            'Thanks for hanging in there. Still working through it, and I’ll tell you the moment it’s done.',
        ];
        return lines[minute % lines.length];
    }
    const lines = [
        'Still on it! Bigger tasks take a few minutes.',
        'Still working, sorry for the wait. Checking things properly takes a moment.',
        `Still going${steps ? `, ${steps}` : ''}. Feel free to grab a coffee.`,
    ];
    return lines[minute % lines.length];
}
