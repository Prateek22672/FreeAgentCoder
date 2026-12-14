import { describe, expect, it } from 'vitest';
import { LabRecorder, makeUp } from './recorder';

describe('what a request carried', () => {
    it('averages each part and keeps the largest request', () => {
        expect(makeUp([])).toBeUndefined();
        expect(makeUp([
            { instructions: 4000, tools: 3000, chat: 1000, results: 2000 },
            { instructions: 4000, tools: 3000, chat: 3000, results: 10000 },
        ])).toEqual({ instructions: 4000, tools: 3000, chat: 2000, results: 6000, largest: 20000 });
    });

    it('writes the make-up under the turn line and ignores the report sent after the turn ended', () => {
        const recorder = new LabRecorder();
        recorder.begin('build it', 0);
        const live = { requests: 2, fyx: false };
        const usage = (results: number) => ({ type: 'usage', sessionTokens: 0, contextTokens: 0, contextLimit: 0, contextParts: { instructions: 5000, tools: 3000, chat: 1000, results } }) as never;
        recorder.capture(usage(1000), live);
        recorder.capture(usage(3000), live);
        recorder.capture({ type: 'turnEnd', turnId: 't', reason: 'completed', durationMs: 60_000, tokens: 23_000, steps: 2, files: [] } as never, live);
        recorder.capture(usage(90_000), live);
        expect(recorder.turns[0]!.context).toEqual({ instructions: 5000, tools: 3000, chat: 1000, results: 2000, largest: 12000 });
        expect(recorder.transcript).toContain('[an average request: instructions 5.0K · tool definitions 3.0K · chat 1.0K · tool results 2.0K · largest 12.0K]');
    });
});
