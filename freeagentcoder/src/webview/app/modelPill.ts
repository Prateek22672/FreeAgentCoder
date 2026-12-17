/**
 * The model pill under the chat box while a task runs (UX phase 6, brief 7.3): the model actually answering, not only
 * the one chosen, and in plain words when the task moved to another model. Fed by the `model` message (sent on each
 * call) and the router's notes, the same notes the task card reads (transcript.ts ROUTE_TO / ROUTE_BACK).
 */

/** "x hit its daily limit; switching to nvidia:…." or "x is unavailable; using y instead." */
const SWITCH_TO = /; switching to (.+)\.$|is unavailable; using (\S+) instead\.$/;
/** "x can answer again, so the task goes back to it." */
const SWITCH_BACK = /^(.+?) can answer again, so the task goes back to it\.$/;

export interface LiveModel {
    /** The model the task started on, as a person reads it ("Gemini 3.7 Flash"). */
    first: string;
    /** The one answering now. */
    name: string;
    /** Its provider ("NVIDIA", "Free trial"). */
    provider: string;
    /** How many times the router moved the task to another model, and its last note on why. */
    switches: number;
    why?: string;
}

/** A call went to `name` at `provider`: the first of the task, or the latest. */
export function noteModel(live: LiveModel | undefined, name: string, provider: string): LiveModel {
    return live ? { ...live, name, provider } : { first: name, name, provider, switches: 0 };
}

/** A router note: counted when it moves the task to another model, else the same state back. */
export function noteSwitch(live: LiveModel, message: string): LiveModel;
export function noteSwitch(live: LiveModel | undefined, message: string): LiveModel | undefined;
export function noteSwitch(live: LiveModel | undefined, message: string): LiveModel | undefined {
    if (!live || !(SWITCH_TO.test(message) || SWITCH_BACK.test(message))) {
        return live;
    }
    return { ...live, switches: live.switches + 1, why: message };
}

/**
 * What the pill says. `chosen` is the choice in words ("Best model", "gemini-3.7-flash"); `live` is set only while a
 * task runs. `switched` is true while the task is on a model other than the one it started on.
 */
export function modelPill(chosen: string, live: LiveModel | undefined): { label: string; title: string; switched: boolean } {
    if (!live) {
        return { label: chosen, title: '', switched: false };
    }
    const switched = live.switches > 0 && live.name !== live.first;
    const now = `${live.provider} · ${live.name}`;
    const times = live.switches === 1 ? 'once' : `${live.switches} times`;
    const title = switched
        ? `Switched to ${now}, from ${live.first}. Free models take turns when one is busy or out for the day. You chose: ${chosen}.${live.why ? `\nLatest: ${live.why}` : ''}`
        : live.switches > 0
          ? `Answering now: ${now}, back on the model it started with after switching ${times}. You chose: ${chosen}.${live.why ? `\nLatest: ${live.why}` : ''}`
          : `Answering now: ${now}. You chose: ${chosen}.`;
    return { label: switched ? `Switched to ${live.name}` : live.name, title, switched };
}
