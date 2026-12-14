import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { COMPANION_DIR } from '../fyx/desktop';
import { fyxInstalled, offerState } from '../fyx/offer';
import { SITE_URL } from '../shared/site';
import { addFailure, addSpecialistOutcome, addTaskShape, buildReport, describeReport, emptyCounters, emptyLearning, fyxReport, type Counters, type Report } from './payload';

/**
 * Anonymous counts, sent only if the user says yes.
 *
 * Off until asked, asked once, and never asked at all when VS Code's own
 * telemetry is turned off. What it answers is narrow and practical: how many
 * keys people actually have, which providers, and what stops tasks — the
 * things that decide what to fix next and how many free keys are enough.
 */

const CONSENT = 'freeagentcoder.telemetry.consent';
const ASKED = 'freeagentcoder.telemetry.asked';
const INSTALL = 'freeagentcoder.telemetry.install';
const COUNTERS = 'freeagentcoder.telemetry.counters';
const SINCE = 'freeagentcoder.telemetry.since';
const SENT = 'freeagentcoder.telemetry.sent';
/** Set at the first task counted from 0.7.1 on; that task is the install's first only if nothing was counted or sent before. */
const FIRST_TASK = 'freeagentcoder.telemetry.firstTask';

/**
 * The project's own site, unless someone points this elsewhere. When the site
 * moves to its own domain, keep a 308 redirect on this address: a 308 preserves
 * the method and the body, so already-published releases keep reporting.
 */
const DEFAULT_ENDPOINT = `${SITE_URL}/api/stats`;

const SEND_EVERY_MS = 12 * 60 * 60 * 1000;

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Due after 12 hours, or on a new day (UTC, the days the admin counts in). Only after 12 hours, a person who used it
 * this morning and reported last evening was missing from "today": the admin's daily numbers ran low.
 */
export function reportDue(last: number, now = Date.now()): boolean {
    return now - last >= SEND_EVERY_MS || utcDay(last) !== utcDay(now);
}
const SEND_TIMEOUT_MS = 8_000;
/**
 * Asked after the first task, not the third. Someone who runs one task and
 * never comes back is exactly the person worth hearing about, and waiting for
 * a third means never hearing from them at all.
 */
const ASK_AFTER_TASKS = 1;

/**
 * Settable, so the site can move without stranding published releases. The
 * setting is application-scoped, so a project cannot redirect it, and only
 * https is accepted, so it cannot be downgraded.
 */
function endpoint(): string {
    const configured = vscode.workspace.getConfiguration('freeagentcoder').get<string>('usageDataEndpoint')?.trim();
    if (configured && /^https:\/\//i.test(configured)) {
        return configured;
    }
    return process.env.FREEAGENTCODER_STATS_URL || DEFAULT_ENDPOINT;
}

export type TelemetryState = 'on' | 'off' | 'unasked' | 'blocked';

export interface KeySnapshot {
    count: number;
    providers: string[];
}

export class Telemetry {
    private counters: Counters;
    private saving?: NodeJS.Timeout;

    constructor(
        private readonly context: vscode.ExtensionContext,
        private readonly keys: () => KeySnapshot,
    ) {
        const saved = context.globalState.get<Counters>(COUNTERS);
        this.counters = saved && typeof saved.tasks === 'number' ? { ...emptyCounters(), ...saved, learning: { ...emptyLearning(), ...saved.learning } } : emptyCounters();
    }

    get state(): TelemetryState {
        if (!vscode.env.isTelemetryEnabled) {
            return 'blocked';
        }
        const choice = this.context.globalState.get<string>(CONSENT);
        if (choice === 'on' || choice === 'off') {
            return choice;
        }
        return 'unasked';
    }

    /** Counts a finished task. Kept on this computer whether or not it is ever sent. */
    taskFinished(
        outcome: 'done' | 'stopped' | 'failed',
        cause?: string,
        specialist?: string,
        shape?: { corrected: boolean; changedCode: boolean; verified: boolean; requests: number; tokens: number },
        kind?: string,
    ): void {
        // A new install's first task: none counted before, ever. Counts reset after each report, so "none in the counters"
        // is not enough; an install that sent a report or counted a task before 0.7.1 is not new.
        const first = !this.context.globalState.get<boolean>(FIRST_TASK) && !this.context.globalState.get<number>(SENT) && this.counters.tasks === 0;
        if (!this.context.globalState.get<boolean>(FIRST_TASK)) {
            void this.context.globalState.update(FIRST_TASK, true);
        }
        addTaskShape(this.counters, { kind, outcome, cause, requests: shape?.requests ?? 0, tokens: shape?.tokens ?? 0, first });
        this.counters.tasks += 1;
        if (shape) {
            const q = (this.counters.quality ??= { corrected: 0, codeTasks: 0, verified: 0, requests: 0, tokens: 0 });
            q.corrected += shape.corrected ? 1 : 0;
            q.codeTasks += shape.changedCode ? 1 : 0;
            q.verified += shape.changedCode && shape.verified ? 1 : 0;
            q.requests += Math.max(0, Math.round(shape.requests));
            q.tokens += Math.max(0, Math.round(shape.tokens));
        }
        if (specialist) {
            addSpecialistOutcome(this.counters, specialist, outcome === 'failed');
        }
        if (outcome === 'done') {
            this.counters.tasksDone += 1;
        } else if (outcome === 'stopped') {
            this.counters.tasksStopped += 1;
        } else {
            this.counters.tasksFailed += 1;
            if (cause) {
                addFailure(this.counters, cause);
            }
        }
        this.save();
        void this.afterTask();
    }

    /** A lesson or a Fyx shortcut was learned. */
    learned(kind: 'lesson' | 'shortcut', count = 1): void {
        this.counters.learning[kind === 'lesson' ? 'lessons' : 'shortcuts'] += Math.max(0, count);
        this.save();
    }

    /** Fyx finished a chore with no model; `shortcut` when it replayed something it learned. */
    fyxDone(tokensSaved: number, shortcut: boolean): void {
        const learning = this.counters.learning;
        learning.fyxTasks += 1;
        learning.shortcutRuns += shortcut ? 1 : 0;
        learning.tokensSaved += Math.max(0, Math.round(tokensSaved));
        this.save();
    }

    imageRead(where: 'locally' | 'model'): void {
        if (where === 'locally') {
            this.counters.readLocally += 1;
        } else {
            this.counters.readByModel += 1;
        }
        this.save();
    }

    /** Fyx on the desktop: its own counts file, if it has run here, and whether it was offered and taken. */
    private fyx(now: number) {
        let usage: unknown;
        try {
            usage = JSON.parse(fs.readFileSync(path.join(COMPANION_DIR, 'fyx-usage.json'), 'utf8'));
        } catch {
            usage = undefined;
        }
        // Its counts file stays after an uninstall: without the app there is nothing to report but the offer.
        return fyxReport(fyxInstalled() ? usage : undefined, offerState(this.context), now);
    }

    /** The exact report that would be sent right now. */
    report(): Report {
        const keys = this.keys();
        const now = Date.now();
        return buildReport({
            install: this.installId(),
            extension: String(this.context.extension.packageJSON.version ?? '0.0.0'),
            editor: vscode.version,
            platform: process.platform,
            since: this.context.globalState.get<number>(SINCE) ?? Date.now(),
            now: Date.now(),
            providers: keys.providers,
            keyCount: keys.count,
            counters: this.counters,
            fyx: this.fyx(now),
        });
    }

    /** The command: shows what would be sent, and lets the choice be made or changed. */
    async choose(): Promise<void> {
        if (this.state === 'blocked') {
            await vscode.window.showInformationMessage(
                'Telemetry is turned off for the whole editor in VS Code settings, so FreeAgentCoder sends nothing. Turn that on first if you want to share anonymous counts.',
            );
            return;
        }
        const on = this.state === 'on';
        const choice = await vscode.window.showInformationMessage(
            on
                ? 'FreeAgentCoder is sending anonymous counts: how many keys you have and which providers, how many tasks ran, their kind (a build, a fix, a question) and size, what stopped them, and whether Fyx on the desktop is used. No code, prompts, file names or keys.'
                : 'Send anonymous counts? Tasks, their kind (a build, a fix, a question) and size, and what stopped them, which providers your keys are from, how much learning saved, and whether Fyx on the desktop is used. It decides what gets fixed next. No code, prompts, file names or keys, ever.',
            on ? 'Stop sending' : 'Send anonymous counts',
            'Show me what is sent',
        );
        if (choice === 'Show me what is sent') {
            const document = await vscode.workspace.openTextDocument({ language: 'json', content: describeReport(this.report()) });
            await vscode.window.showTextDocument(document, { preview: true });
            return this.choose();
        }
        if (choice === 'Stop sending') {
            await this.context.globalState.update(CONSENT, 'off');
        } else if (choice === 'Send anonymous counts') {
            await this.context.globalState.update(CONSENT, 'on');
            await this.context.globalState.update(ASKED, true);
            void this.flush(true);
        }
    }

    /** The panel was opened: the counts go if they are due (the first use of a day), so a day without a task still counts. */
    opened(): void {
        if (this.state === 'on') {
            void this.flush();
        }
    }

    /** Sends the counts after a task, when sharing is on. The question itself is the welcome card. */
    private async afterTask(): Promise<void> {
        if (this.state === 'on') {
            void this.flush();
        }
    }

    /** The welcome card is shown until the user answers it, and never when VS Code's telemetry is off. */
    needsWelcome(): boolean {
        return this.state === 'unasked' && !this.context.globalState.get<boolean>(ASKED);
    }

    /** The answer to the welcome card: "OK, start using the agent" shares, "Close" does not. */
    async decide(share: boolean): Promise<void> {
        await this.context.globalState.update(ASKED, true);
        if (this.state === 'blocked') {
            return;
        }
        await this.context.globalState.update(CONSENT, share ? 'on' : 'off');
        if (share) {
            void this.flush(true);
        }
    }

    async flush(force = false): Promise<void> {
        if (this.state !== 'on') {
            return;
        }
        const last = this.context.globalState.get<number>(SENT) ?? 0;
        if (!force && !reportDue(last)) {
            return;
        }
        const report = this.report();
        try {
            const response = await fetch(endpoint(), {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(report),
                signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
            });
            if (!response.ok) {
                return;
            }
        } catch {
            // Never worth bothering the user about, and never worth retrying hard.
            return;
        }
        this.counters = emptyCounters();
        await this.context.globalState.update(COUNTERS, this.counters);
        await this.context.globalState.update(SINCE, Date.now());
        await this.context.globalState.update(SENT, Date.now());
    }

    installId(): string {
        let id = this.context.globalState.get<string>(INSTALL);
        if (!id) {
            id = randomUUID();
            void this.context.globalState.update(INSTALL, id);
            void this.context.globalState.update(SINCE, Date.now());
        }
        return id;
    }

    /** Written back rarely: counters change often and none of it is urgent. */
    private save(): void {
        clearTimeout(this.saving);
        this.saving = setTimeout(() => void this.context.globalState.update(COUNTERS, this.counters), 2_000);
    }

    dispose(): void {
        clearTimeout(this.saving);
        void this.context.globalState.update(COUNTERS, this.counters);
    }
}
