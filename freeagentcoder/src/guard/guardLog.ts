import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

/**
 * The guard's log (the owner, 30 Nov: "make abnormal behaviour from testers' devices visible in the admin pages so we
 * see what we missed"). Every rule of the guard that fires adds one event here, the last 200 kept, in a file Fyx on the
 * desktop writes the same way (fyx-guard.json). What leaves the computer is only a count per kind and place, and only for
 * installs that agreed to share (learning/health.ts). An event is a kind, a place in our code or a rule's name, and a
 * time: never anything the person typed, no file contents, no paths.
 */

export const GUARD_KINDS = ['crash', 'error', 'loop', 'stuck', 'restart', 'memory', 'lag', 'offscreen', 'orphan', 'safe-mode', 'timer'] as const;
export type GuardKind = (typeof GUARD_KINDS)[number];

export interface GuardEvent {
    kind: GuardKind;
    where: string;
    at: number;
}

export interface GuardLog {
    product: 'fac' | 'fyx';
    version: string;
    events: GuardEvent[];
}

/** The last this many events are kept. */
export const GUARD_LOG_SIZE = 200;
/** The same kind in the same place is written at most once in this time: an error in a loop must not push everything else out. */
const SAME_EVENT_MS = 10_000;

/** Where the guard keeps its files, beside Fyx's (~/.freeagentcoder). */
export function guardDir(): string {
    return process.env.FREEAGENTCODER_GUARD_DIR ?? path.join(os.homedir(), '.freeagentcoder');
}

export const GUARD_LOG = 'guard-log.json';
export const FYX_GUARD_LOG = 'fyx-guard.json';

/** A place in code ("session.ts:212", "extension.js:1:48211" in a bundle) or a rule's name ("tool:run_command"). */
const CODE_PLACE = /^[A-Za-z0-9_.-]{1,60}\.[cm]?[jt]sx?:\d{1,7}(?::\d{1,7})?$/;
const RULE_NAME = /^[a-z][a-z0-9_.:-]{0,47}$/;
export const isGuardPlace = (where: string): boolean => CODE_PLACE.test(where) || RULE_NAME.test(where);
/** A released version, "0.7.0" or "0.8.59": the only kind the site keeps. */
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
export const isGuardVersion = (version: string): boolean => VERSION.test(version);

/** The log in a file, or undefined when it is missing or not one (a file half-written by another window reads as missing). */
export function readGuardLog(file: string): GuardLog | undefined {
    try {
        const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<GuardLog>;
        if ((raw.product !== 'fac' && raw.product !== 'fyx') || typeof raw.version !== 'string' || !Array.isArray(raw.events)) {
            return undefined;
        }
        const events = raw.events.filter(
            (e): e is GuardEvent => !!e && (GUARD_KINDS as readonly string[]).includes(e.kind) && typeof e.where === 'string' && isGuardPlace(e.where) && Number.isFinite(e.at),
        );
        return { product: raw.product, version: raw.version, events };
    } catch {
        return undefined;
    }
}

/**
 * Adds one event to the log, keeping the last 200. A new version starts the log afresh: its events would otherwise be
 * counted against the new version. Replaced in one step, so a reader never gets half a file. Best effort: false when it
 * could not be written.
 */
export function appendGuardEvent(file: string, product: GuardLog['product'], version: string, event: GuardEvent): boolean {
    const where = isGuardPlace(event.where) ? event.where : 'unknown';
    const log = readGuardLog(file);
    const kept = log && log.product === product && log.version === version ? log.events : [];
    const next: GuardLog = { product, version, events: [...kept, { kind: event.kind, where, at: event.at }].slice(-GUARD_LOG_SIZE) };
    try {
        mkdirSync(path.dirname(file), { recursive: true });
        const temporary = `${file}.${process.pid}.tmp`;
        writeFileSync(temporary, JSON.stringify(next), 'utf8');
        renameSync(temporary, file);
        return true;
    } catch {
        return false;
    }
}

/**
 * The first frame of a stack that is in our own code, as "file.ts:line": the file's name only, never its folder. In the
 * packaged extension that is the bundle, where the column says more than the line (it is nearly all one line), so a
 * bundle's place keeps its column ("extension.js:1:48211"). Undefined when no frame is ours.
 */
export function ourFrame(stack: string | undefined, root: string): string | undefined {
    if (!stack || !root) {
        return undefined;
    }
    const mine = normalise(root).replace(/\/+$/, '') + '/';
    for (const line of stack.split('\n')) {
        const text = line.trim();
        if (!text.startsWith('at ')) {
            continue;
        }
        // "at fn (C:\My Projects\x\file.ts:12:5)" or "at C:\x\file.ts:12:5": folders may have spaces in them.
        const frame = /^(.*):(\d+):(\d+)$/.exec(/\(([^()]*)\)$/.exec(text)?.[1] ?? text.slice(3));
        if (!frame) {
            continue;
        }
        const written = fromUrl(frame[1]!).replace(/\\/g, '/');
        const file = normalise(written);
        if (!file.startsWith(mine) || /(?:^|\/)node_modules\//.test(file.slice(mine.length))) {
            continue;
        }
        // Compared without case on Windows, but named as written.
        const name = written.slice(written.lastIndexOf('/') + 1);
        const place = /\.[cm]?js$/.test(name) ? `${name}:${frame[2]}:${frame[3]}` : `${name}:${frame[2]}`;
        return isGuardPlace(place) ? place : undefined;
    }
    return undefined;
}

/** A frame's file as a path: "file:///c:/My%20Projects/x.js" is "c:/My Projects/x.js". */
function fromUrl(file: string): string {
    if (!file.startsWith('file://')) {
        return file;
    }
    try {
        const plain = decodeURIComponent(file.replace(/^file:\/\//, ''));
        return /^\/[A-Za-z]:/.test(plain) ? plain.slice(1) : plain;
    } catch {
        return file;
    }
}

function normalise(file: string): string {
    const forward = file.replace(/\\/g, '/');
    return process.platform === 'win32' ? forward.toLowerCase() : forward;
}

/** This window's log: set when the guard starts (guard.ts), so any rule can add to it with one call. */
let current: { file: string; version: string; root: string } | undefined;
const lastWritten = new Map<string, number>();

/** `root` is the extension's own folder: a stack frame in it is our code. */
export function useGuardLog(version: string, root: string, dir = guardDir()): void {
    current = { file: path.join(dir, GUARD_LOG), version, root };
    lastWritten.clear();
}

/**
 * An error from our own code, by the place it came from: never its message, which may hold a path or what the person
 * typed. An error from another extension (they share the process) has no frame of ours and is left out, unless a
 * `fallback` place is given (a failed start is ours whatever threw).
 */
export function logGuardError(error: unknown, kind: 'error' | 'crash' = 'error', fallback?: string): void {
    if (!current) {
        return;
    }
    const where = ourFrame(error instanceof Error ? error.stack : undefined, current.root) ?? fallback;
    if (where) {
        logGuard(kind, where);
    }
}

/** Notes that a rule fired. Quiet, and never throws: the guard must not become a fault of its own. */
export function logGuard(kind: GuardKind, where: string, now = Date.now()): void {
    if (!current) {
        return;
    }
    const key = `${kind}|${where}`;
    if (now - (lastWritten.get(key) ?? -Infinity) < SAME_EVENT_MS) {
        return;
    }
    lastWritten.set(key, now);
    appendGuardEvent(current.file, 'fac', current.version, { kind, where, at: now });
}
