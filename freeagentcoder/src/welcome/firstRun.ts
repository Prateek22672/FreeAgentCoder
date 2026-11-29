/**
 * The first-run checklist: three things to try, each with Show me, ticked off as they are done and gone once all three
 * are, or when hidden (0.6.9 plan, after Claude Code's "Show me"). It teaches what FreeAgentCoder is for by doing it:
 * asking about the code, changing it with proof, and testing it like a person would.
 */

export type FirstStep = 'ask' | 'build' | 'test';

export interface FirstRunState {
    done: FirstStep[];
    hidden: boolean;
    /** Finished tasks: someone with this many is not new, and the list no longer shows. */
    tasks: number;
}

export interface FirstStepView {
    id: FirstStep;
    title: string;
    why: string;
    done: boolean;
    /** Put in the box by Show me, for the person to read and send; the test step runs its command instead. */
    prompt?: string;
}

export const FIRST_RUN_KEY = 'freeagentcoder.firstRun';
export const NOT_NEW_AFTER = 8;

export function emptyFirstRun(): FirstRunState {
    return { done: [], hidden: false, tasks: 0 };
}

/**
 * Someone still new here: fewer finished tasks than NOT_NEW_AFTER, and the checklist not waved away. The checklist and the
 * home screen's "New here?" line to the tour both go by it, with or without a folder open.
 */
export function isNewHere(state: FirstRunState | undefined): boolean {
    return !state?.hidden && (state?.tasks ?? 0) < NOT_NEW_AFTER;
}

/** The list for the home screen, or undefined when it should not show. */
export function firstRunView(state: FirstRunState | undefined, context: { emptyFolder: boolean; canTest: boolean }): FirstStepView[] | undefined {
    const s = state ?? emptyFirstRun();
    if (!isNewHere(s)) {
        return undefined;
    }
    const done = new Set(s.done);
    const steps: FirstStepView[] = [
        context.emptyFolder
            ? { id: 'ask', title: 'Ask anything about code', why: 'A question gets an answer, not changes to your files.', done: done.has('ask'), prompt: 'What is the simplest way to build a small web app with a database? Answer briefly.' }
            : { id: 'ask', title: 'Ask about this project', why: 'It reads the code first, then answers, and changes nothing.', done: done.has('ask'), prompt: 'Explain what this project does and how it is laid out, briefly.' },
        context.emptyFolder
            ? { id: 'build', title: 'Build something and see it run', why: 'It plans, writes, runs and checks it, and shows the proof.', done: done.has('build'), prompt: 'Build a one-page to-do app here, with tasks saved in the browser, and open it.' }
            : { id: 'build', title: 'Change something, with proof', why: 'Every change is checked, shown as a diff, and can be undone.', done: done.has('build'), prompt: 'Find one small, useful fix in this project, make it, and prove it works.' },
        context.canTest
            ? { id: 'test', title: 'Test your project', why: 'Runs your build, types, lint and tests, and explains each failure.', done: done.has('test') }
            : { id: 'test', title: 'Test the app like a person would', why: 'Presses every button and link in a real browser, and lists what broke.', done: done.has('test'), prompt: 'Run the agentic test on the app: press every button and link and tell me what breaks.' },
    ];
    return steps.every((step) => step.done) ? undefined : steps;
}

/** What a finished task ticks off: a question answered, a change made, a test run. */
export function afterTask(state: FirstRunState | undefined, task: { completed: boolean; changedCode: boolean; tested: boolean }): FirstRunState {
    const s = state ?? emptyFirstRun();
    if (!task.completed) {
        return s;
    }
    const done = new Set(s.done);
    if (task.tested) {
        done.add('test');
    } else if (task.changedCode) {
        done.add('build');
    } else {
        done.add('ask');
    }
    return { ...s, done: [...done], tasks: s.tasks + 1 };
}
