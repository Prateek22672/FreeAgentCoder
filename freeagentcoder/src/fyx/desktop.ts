import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Habit } from '../welcome/suggest';

/**
 * Fyx on the desktop: the companion app (desktop/fyx) shows what FreeAgentCoder worked on when the laptop opens,
 * read from a small file in the person's home folder, and hands requests back through a vscode:// link. The file is
 * written only once the companion has made its secret there, so without the app nothing is written anywhere.
 */
export const COMPANION_DIR = path.join(os.homedir(), '.freeagentcoder');
const TODAY_FILE = 'today.json';
const TASKS = 20;
const PROJECTS = 5;

export interface TodayTask {
    prompt: string;
    kind: string;
    outcome: Habit['outcome'];
    at: number;
    project: string;
    folder: string;
    chatId?: string;
}

export interface TodaySnapshot {
    version: 1;
    updatedAt: number;
    /** Newest first. */
    tasks: TodayTask[];
    /** Folders worked in, most recent first. */
    projects: { name: string; folder: string; lastAt: number }[];
    /** How many working keys the person has here, so Fyx can offer to use them. Counts only, never a key. */
    keys?: { total: number; groq: number; gemini: number };
    /** This VS Code's program, so Fyx can start it or bring a project to the front with no link for VS Code to ask about. */
    exe?: string;
}

export function todaySnapshot(habits: Habit[], now: number): TodaySnapshot {
    const withFolder = habits.filter((h) => typeof h.workspace === 'string' && h.workspace).sort((a, b) => b.at - a.at);
    const tasks = withFolder.slice(0, TASKS).map((h) => ({
        prompt: h.prompt,
        kind: h.kind,
        outcome: h.outcome,
        at: h.at,
        project: path.basename(h.workspace!),
        folder: h.workspace!,
        ...(h.chatId ? { chatId: h.chatId } : {}),
    }));
    const projects = new Map<string, { name: string; folder: string; lastAt: number }>();
    for (const h of withFolder) {
        if (!projects.has(h.workspace!)) {
            projects.set(h.workspace!, { name: path.basename(h.workspace!), folder: h.workspace!, lastAt: h.at });
        }
    }
    return { version: 1, updatedAt: now, tasks, projects: [...projects.values()].slice(0, PROJECTS) };
}

/**
 * Writes the snapshot for the companion; false when it is not installed. Its secret is the sign, not the folder:
 * other FreeAgentCoder tools (the release check) use ~/.freeagentcoder too.
 */
export async function writeToday(habits: Habit[], now: number, dir = COMPANION_DIR, extra?: Pick<TodaySnapshot, 'keys' | 'exe'>): Promise<boolean> {
    const there = await stat(path.join(dir, 'link.key')).then((s) => s.isFile(), () => false);
    if (!there) {
        return false;
    }
    const file = path.join(dir, TODAY_FILE);
    const temp = `${file}.${process.pid}.tmp`;
    await mkdir(dir, { recursive: true });
    await writeFile(temp, JSON.stringify({ ...todaySnapshot(habits, now), ...extra }, null, 2));
    // Replaced in one step, so the companion never reads half a file.
    await rename(temp, file);
    return true;
}

export type AskLink = { ok: true; text: string; folder?: string; shot?: string; trusted: boolean } | { ok: false; error: string };

/** A screen grab's name: letters, digits and dashes only, so a link can never point outside the shots folder. */
const SHOT_ID = /^[a-z0-9-]{8,64}$/;
const SHOT_MAX = 8 * 1024 * 1024;

/**
 * A screen grab Fyx saved for a request (~/.freeagentcoder/shots/<id>.png and its preview), as a chat attachment.
 * Read once, then removed: the picture was for this request only.
 */
export async function takeShot(id: string, dir = COMPANION_DIR): Promise<{ name: string; kind: 'image'; mimeType: string; size: number; data: string; thumb?: string } | undefined> {
    if (!SHOT_ID.test(id)) {
        return undefined;
    }
    const file = path.join(dir, 'shots', `${id}.png`);
    try {
        const bytes = await readFile(file);
        if (bytes.length > SHOT_MAX) {
            return undefined;
        }
        const thumb = (await readFile(path.join(dir, 'shots', `${id}.thumb`), 'utf8').catch(() => '')).trim();
        await Promise.all([file, path.join(dir, 'shots', `${id}.thumb`)].map((f) => rm(f, { force: true })));
        return { name: 'screen.png', kind: 'image', mimeType: 'image/png', size: bytes.length, data: bytes.toString('base64'), ...(thumb.startsWith('data:image/') && thumb.length < 60_000 ? { thumb } : {}) };
    } catch {
        return undefined;
    }
}

/** What is remembered when the person lets Fyx use their keys: tied to this Fyx's secret, so a new install asks again. */
export function keysConsent(linkSecret: string): string {
    return createHash('sha256').update(`fyx-consent:${linkSecret}`).digest('hex');
}

/** The secret the companion made on first run: only a link carrying it may send a request by itself. */
export async function linkKey(dir = COMPANION_DIR): Promise<string | undefined> {
    const key = (await readFile(path.join(dir, 'link.key'), 'utf8').catch(() => '')).trim();
    return key.length >= 32 ? key : undefined;
}

function sameSecret(a: string, b: string): boolean {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * vscode://PrateekKoratala.freeagentcoder/ask?q=…&folder=…&k=… from the companion. Any page on the web can open such
 * a link, so without the companion's secret the request is only put in the chat's box for the person to send; with
 * it, it is sent like a typed request (the permission mode still decides what needs an OK). Undefined when the link
 * is not this one.
 */
export function readAsk(linkPath: string, query: string, key?: string): AskLink | undefined {
    if (linkPath !== '/ask') {
        return undefined;
    }
    const params = new URLSearchParams(query);
    const text = (params.get('q') ?? '').trim();
    if (!text) {
        return { ok: false, error: 'The request from Fyx was empty.' };
    }
    const folder = params.get('folder')?.trim() || undefined;
    const shot = params.get('shot')?.trim() || undefined;
    const given = params.get('k') ?? '';
    const trusted = !!key && !!given && sameSecret(given, key);
    // Only the companion may attach a picture: a link from anywhere else gets the words alone.
    return { ok: true, text: text.slice(0, 4000), ...(folder ? { folder } : {}), ...(shot && trusted && SHOT_ID.test(shot) ? { shot } : {}), trusted };
}

/** vscode://…/share-keys?k=…: the companion asks to use the person's keys; only a link with its secret is heard. */
export function readShareKeys(linkPath: string, query: string, key?: string): boolean | undefined {
    if (linkPath !== '/share-keys') {
        return undefined;
    }
    const given = new URLSearchParams(query).get('k') ?? '';
    return !!key && !!given && sameSecret(given, key);
}

/** A key the person lets Fyx use for voice and understanding on this computer. */
export interface SharedKey {
    provider: string;
    label: string;
    last4: string;
    secret: string;
}

const KEYS_FILE = 'keys.enc';

/** Encrypted with a key made from the companion's secret: only this extension and the companion can read it. */
function cipherKey(linkSecret: string): Buffer {
    return createHash('sha256').update(`fyx-keys:${linkSecret}`).digest();
}

/** Writes the keys Fyx may use, encrypted (AES-256-GCM), replacing the file in one step. */
export async function writeSharedKeys(keys: SharedKey[], linkSecret: string, now: number, dir = COMPANION_DIR): Promise<void> {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', cipherKey(linkSecret), iv);
    const data = Buffer.concat([cipher.update(JSON.stringify({ keys, at: now })), cipher.final()]);
    const body = { v: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
    const file = path.join(dir, KEYS_FILE);
    const temp = `${file}.${process.pid}.tmp`;
    await writeFile(temp, JSON.stringify(body));
    await rename(temp, file);
}

/** Reads them back, as the companion does; undefined when there is no file or the secret does not open it. */
export async function readSharedKeys(linkSecret: string, dir = COMPANION_DIR): Promise<SharedKey[] | undefined> {
    try {
        const body = JSON.parse(await readFile(path.join(dir, KEYS_FILE), 'utf8')) as { iv: string; tag: string; data: string };
        const decipher = createDecipheriv('aes-256-gcm', cipherKey(linkSecret), Buffer.from(body.iv, 'base64'));
        decipher.setAuthTag(Buffer.from(body.tag, 'base64'));
        const plain = Buffer.concat([decipher.update(Buffer.from(body.data, 'base64')), decipher.final()]).toString('utf8');
        return (JSON.parse(plain) as { keys: SharedKey[] }).keys;
    } catch {
        return undefined;
    }
}

/** Two spellings of one folder: Windows paths ignore case and slash direction. */
export function sameFolder(a: string, b: string): boolean {
    const norm = (p: string) => path.resolve(p).replace(/[\\/]+$/, '');
    return process.platform === 'win32' ? norm(a).toLowerCase() === norm(b).toLowerCase() : norm(a) === norm(b);
}

/** A request for another folder waits here while that folder opens in a new window, which then takes it. */
export interface PendingAsk {
    text: string;
    folder: string;
    trusted: boolean;
    shot?: string;
    at: number;
}

export const PENDING_ASK = 'freeagentcoder.pendingAsk';

/** The waiting request this window should take: for its folder, and from the last two minutes. */
export function pendingFor(pending: PendingAsk | undefined, root: string | undefined, now: number): PendingAsk | undefined {
    return pending && root && sameFolder(pending.folder, root) && now - pending.at < 2 * 60 * 1000 ? pending : undefined;
}
