import type { ToWebview } from '../shared/protocol';

export const CLOSED_MID_TASK = 'VS Code closed while this task was running. Everything up to its last finished step is kept: send "Continue" to carry on from there.';

/**
 * A chat saved while its task ran (saveWhileRunning) ends on a task that never ended. Opened again, that task is shown
 * as stopped, with how to carry on, instead of working forever.
 */
export function closeUnfinished(transcript: ToWebview[]): ToWebview[] {
    const start = [...transcript].reverse().find((m) => m.type === 'turnStart' && !m.quiet);
    if (start?.type !== 'turnStart' || transcript.some((m) => m.type === 'turnEnd' && m.turnId === start.turnId)) {
        return transcript;
    }
    return [
        ...transcript,
        { type: 'notice', turnId: start.turnId, message: CLOSED_MID_TASK, level: 'info' },
        { type: 'turnEnd', turnId: start.turnId, reason: 'aborted', steps: 0, durationMs: 0, tokens: 0, files: [], canUndo: false },
    ];
}
