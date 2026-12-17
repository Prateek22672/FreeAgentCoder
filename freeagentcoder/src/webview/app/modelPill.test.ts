import { describe, expect, it } from 'vitest';
import { modelPill, noteModel, noteSwitch } from './modelPill';

describe('the model pill while a task runs', () => {
    it('shows the choice when no task runs', () => {
        expect(modelPill('Best model', undefined)).toEqual({ label: 'Best model', title: '', switched: false });
    });

    it('shows the model actually answering, and what was chosen', () => {
        const live = noteModel(undefined, 'Gemini 3.7 Flash', 'Gemini');
        const pill = modelPill('Best model', live);
        expect(pill.label).toBe('Gemini 3.7 Flash');
        expect(pill.switched).toBe(false);
        expect(pill.title).toBe('Answering now: Gemini · Gemini 3.7 Flash. You chose: Best model.');
    });

    it('says plainly when the router moved the task to another model, and why', () => {
        let live = noteModel(undefined, 'Gemini 3.7 Flash', 'Gemini');
        const why = 'gemini-3.7-flash hit its daily limit; switching to nvidia:nvidia/nemotron-3-ultra-550b-a55b.';
        live = noteSwitch(live, why);
        live = noteModel(live, 'Nemotron 3 Ultra', 'NVIDIA');
        const pill = modelPill('Best model', live);
        expect(pill.switched).toBe(true);
        expect(pill.label).toBe('Switched to Nemotron 3 Ultra');
        expect(pill.title).toContain('Switched to NVIDIA · Nemotron 3 Ultra, from Gemini 3.7 Flash.');
        expect(pill.title).toContain(`Latest: ${why}`);
    });

    it('counts "unavailable; using" as a switch too', () => {
        const live = noteSwitch(noteModel(undefined, 'A', 'P'), 'groq:llama is unavailable; using gemini-3.7-flash instead.');
        expect(live?.switches).toBe(1);
    });

    it('a call to another model with no router note is shown, but not called a switch', () => {
        const live = noteModel(noteModel(undefined, 'Gemini 3.7 Flash', 'Gemini'), 'Gemini 3.6 Flash', 'Gemini');
        const pill = modelPill('Best model', live);
        expect(pill.label).toBe('Gemini 3.6 Flash');
        expect(pill.switched).toBe(false);
    });

    it('back on the first model after a switch: no longer marked, the title says it came back', () => {
        let live = noteModel(undefined, 'Gemini 3.7 Flash', 'Gemini');
        live = noteSwitch(live, 'x hit its per-day limit; switching to nvidia:nemotron.');
        live = noteModel(live, 'Nemotron', 'NVIDIA');
        live = noteSwitch(live, 'gemini:gemini-3.7-flash can answer again, so the task goes back to it.');
        live = noteModel(live, 'Gemini 3.7 Flash', 'Gemini');
        const pill = modelPill('Best model', live);
        expect(pill.switched).toBe(false);
        expect(pill.label).toBe('Gemini 3.7 Flash');
        expect(pill.title).toContain('back on the model it started with after switching 2 times');
    });

    it('other notes change nothing, and a note before any model is ignored', () => {
        const live = noteModel(undefined, 'A', 'P');
        expect(noteSwitch(live, 'Estimate: about 2 to 4 minutes.')).toBe(live);
        expect(noteSwitch(live, 'gemini hit its per-minute limit; waiting 10s.')).toBe(live);
        expect(noteSwitch(undefined, 'x; switching to y.')).toBeUndefined();
    });
});
