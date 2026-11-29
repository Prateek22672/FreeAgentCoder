/**
 * A task that stopped moving (the owner, 30 Nov: "a guard that monitors glitches, loops and faults"). It is working, yet
 * for eight minutes nothing has come: no model reply and no tool call. That is said once, quietly, with Stop and Keep
 * waiting (guard.ts); a task waiting for the person's OK is not stuck, it is waiting for them.
 */

export const STUCK_MS = 8 * 60_000;

/** What a working task posts that shows it moving: the model's words, thinking or token count, or a tool at work. */
const PROGRESS = new Set(['turnStart', 'text', 'reasoning', 'assistant', 'usage', 'toolStart', 'toolOutput', 'toolEnd', 'diff', 'todos', 'approvalResolved', 'autoApproved']);

export class StuckWatch {
    /** When the working task last moved; undefined when no task is working. */
    private last?: number;
    /** Waiting for the person's OK. */
    private asking = false;
    private noted = false;
    private asked = false;
    /** The tools at work, by call. */
    private readonly tools = new Map<string, string>();

    /** A message the task posted. */
    saw(message: { type: string; tool?: string; callId?: string }, now: number): void {
        if (message.type === 'turnEnd') {
            this.last = undefined;
            this.asking = false;
            this.tools.clear();
            this.noted = this.asked = false;
            return;
        }
        if (message.type === 'approval') {
            this.asking = true;
            return;
        }
        if (!PROGRESS.has(message.type)) {
            return;
        }
        if (message.type === 'approvalResolved') {
            this.asking = false;
        } else if (message.type === 'turnStart') {
            this.tools.clear();
        } else if (message.type === 'toolStart' && message.callId) {
            this.tools.set(message.callId, message.tool ?? '');
        } else if (message.type === 'toolEnd' && message.callId) {
            this.tools.delete(message.callId);
        }
        this.last = now;
        this.noted = this.asked = false;
    }

    /**
     * Where a working task has been still for eight minutes, not yet asked about: the tool it is in ("tool:run_command";
     * any other tool, an MCP server's for one, as "tool:other" since its name may be the person's) or the model.
     */
    stalled(busy: boolean, now: number): string | undefined {
        if (!busy || this.asking || this.asked || this.last === undefined || now - this.last < STUCK_MS) {
            return undefined;
        }
        const tool = [...this.tools.values()].pop();
        return tool === undefined ? 'model' : /^[a-z][a-z_]{1,30}$/.test(tool) && !tool.startsWith('mcp_') ? `tool:${tool}` : 'tool:other';
    }

    /** True the first time a stall is seen, so the log has each stall once however long it lasts. */
    firstSight(): boolean {
        const first = !this.noted;
        this.noted = true;
        return first;
    }

    /** The person was asked: not again for this stall. */
    markAsked(): void {
        this.asked = true;
    }

    /** "Keep waiting": asked again only after another eight minutes without anything. */
    waitMore(now: number): void {
        this.last = now;
        this.asked = false;
    }
}
