import type { AssistantMessage, Message, ToolSchema } from '../types';
import { estimateTokens } from '../util/text';
import { isOverloaded, ProviderError, type ProviderErrorKind } from './errors';
import { imageTokens } from './images';
import { pickModel } from './presets';
import type { ChatRequest, Provider, StreamEvent } from './types';

/**
 * The model router makes a pile of rate-limited free tiers behave like one
 * dependable model.
 *
 * - Failover is per model CALL, never per agent run: a file edited or a
 *   command run in step 3 is never redone because step 4 changed provider.
 * - A failing model hands over to the next one at once and cools down (longer
 *   after repeated failures). Short rate limits and server hiccups are only
 *   waited out in place when no other model can answer.
 * - A model that is busy at its provider (no reply in time, "high demand") is
 *   set aside for every key that calls it, for three minutes and longer if it
 *   stays busy, and is only tried again before then when nothing else is left.
 *   The task goes back to it when it can answer, up to three times a task.
 * - Requests too big for a provider's free tier are routed around it.
 * - A retired model id is replaced from the provider's live model list.
 * - A refusal is final: we never shop a declined request to another provider.
 * - A task stays on the model that answered its last step while that model
 *   can answer: the same model reads the same growing history (its provider's
 *   cache of it too), and a task that had to move on never flips back.
 *   newTask() starts the next task on the best model again.
 */

/**
 * A reply going round in circles: the same sentence, at least 20 characters, a sixth time. On 14 Nov a model wrote "We
 * need to ensure we are not adding anything that would break the final client acceptance." about 60 times over nearly
 * four minutes. The attempt is stopped and counts as failed, so the step goes to another model.
 */
export class LoopWatch {
  private pending = '';
  private readonly counts = new Map<string, number>();
  repeated = '';

  static readonly TIMES = 6;
  static readonly SHORTEST = 20;

  /** True once a sentence has come back too often. */
  feed(delta: string): boolean {
    this.pending += delta;
    const parts = this.pending.split(/\n+|(?<=[.!?])\s+/);
    this.pending = parts.pop() ?? '';
    for (const part of parts) {
      const sentence = part.trim().toLowerCase().replace(/\s+/g, ' ');
      if (sentence.length < LoopWatch.SHORTEST || /^[`|\-=*#>\s]+$/.test(sentence)) continue;
      const count = (this.counts.get(sentence) ?? 0) + 1;
      this.counts.set(sentence, count);
      if (count >= LoopWatch.TIMES) {
        this.repeated = part.trim();
        return true;
      }
    }
    return false;
  }
}

export interface RouterEntry {
  provider: Provider;
  model: string;
  contextWindow: number;
  maxRequestTokens?: number;
  /** For model re-resolution when the id is retired. */
  prefer?: RegExp[];
  temperature?: number;
  /** Shown in notices when several entries share a model, e.g. one entry per API key. */
  label?: string;
  /** A weak last resort (e.g. a free router that picks any model): used after every other model. */
  fallback?: boolean;
  /** How long this model may take to start answering while another could take over (default: by request size). */
  firstReplyMs?: number;
}

export type RouterEvent =
  | StreamEvent
  /** A model attempt is starting; `ref` is "provider:model". */
  | { type: 'model'; ref: string }
  | { type: 'notice'; message: string }
  /** The attempt failed after streaming some output; UIs should discard it. */
  | { type: 'reset' };

export class ContextTooLargeError extends Error {
  constructor(
    readonly estimatedTokens: number,
    readonly largestBudget: number,
  ) {
    super(`The conversation (~${estimatedTokens} tokens) is larger than any configured model accepts (${largestBudget}).`);
    this.name = 'ContextTooLargeError';
  }
}

export class AllProvidersFailedError extends Error {
  constructor(readonly failures: { ref: string; error: ProviderError }[]) {
    super(
      failures.length
        ? `Every model failed:\n${failures.map((f) => `  • ${f.ref}: ${f.error.message}`).join('\n')}`
        : 'No model is configured. Add a free API key (run: agentic setup).',
    );
    this.name = 'AllProvidersFailedError';
  }
}

/** One model call, for dashboards and logs. */
export interface CallRecord {
  ref: string;
  provider: string;
  model: string;
  ok: boolean;
  /** Set when the call failed. */
  errorKind?: ProviderErrorKind;
  error?: string;
  ms: number;
  usage?: { inputTokens: number; outputTokens: number };
  at: number;
}

export interface EntryStatus {
  ref: string;
  provider: string;
  model: string;
  label?: string;
  budget: number;
  /** ms until the cooldown ends (0 = usable now). */
  cooldownMs: number;
  disabled?: string;
}

export interface RouterOptions {
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Longest rate-limit wait handled in place (only when no other model can answer). */
  maxInlineWaitMs?: number;
  /** Called after every model call, successful or not. */
  onCall?: (record: CallRecord) => void;
}

const OUTPUT_RESERVE = 8_192;
/** Cooldown after a transient failure when another model took over; doubles per consecutive failure. */
const TRANSIENT_COOLDOWN_MS: Partial<Record<ProviderErrorKind, number>> = { server: 30_000, network: 15_000, bad_request: 60_000 };
/** Different providers unreachable in a row that mean the connection here is down, and the waits for it to come back. */
const OFFLINE_PROVIDERS = 3;
const OFFLINE_WAITS_MS = [3_000, 8_000, 15_000, 30_000];
/** How long, and how often per request, a step that needs a strong model waits for one rather than taking a fallback. */
const STRONG_WAIT_MS = 90_000;
const STRONG_WAITS = 2;

/** The request never reached the provider: no connection, no DNS, a reset socket. Not a slow or busy model. */
export function isUnreachable(error: ProviderError): boolean {
  return (
    error.kind === 'network' &&
    !isOverloaded(error) &&
    /fetch failed|failed to fetch|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|ENETDOWN|EHOSTUNREACH|getaddrinfo|socket hang up|UND_ERR_(?:CONNECT|SOCKET)|network (?:error|is unreachable)/i.test(error.message)
  );
}
const MAX_TRANSIENT_COOLDOWN_MS = 5 * 60_000;
/** A day's rate limit parks the model this long when the provider names no reset: it will not come back sooner. */
const DAY_PARK_MS = 3 * 3_600_000;
/** A minute's rate limit shorter than this is waited out on the same model once, rather than switching. */
const SHORT_WAIT_MS = 20_000;
/** Thinking this long without starting its answer, while another model could take over: the next model carries on. */
const THINK_LIMIT_MS = 100_000;
/**
 * How long a busy model is set aside; doubles while it stays busy. Short, because a busy spell at Gemini mostly
 * passes in a minute or two, and what the task does meanwhile costs far more than trying again: on 17 Dec four of
 * eight builds were left on a fallback for most of their steps after Gemini was busy once (a pharmacy desk: 173
 * steps, 4.6M tokens). Trying a model that is still busy costs 20 to 50 seconds.
 */
const OVERLOAD_PARK_MS = 3 * 60_000;
/** How long an overloaded provider's other models rest after two of them were busy in a row. */
const PROVIDER_OVERLOAD_PARK_MS = 2 * 60_000;
const MAX_OVERLOAD_PARK_MS = 30 * 60_000;
/**
 * How many times one task goes back to the model it left only because it was busy. More than once (17 Dec: Gemini
 * was busy a second time and the rest of a 2M-token build ran on the fallback), but not without end: each change of
 * model reads the whole task afresh.
 */
const MAX_RETURNS = 3;

/**
 * How long a model may take to send anything while another model could take
 * over: half a minute, plus a second per thousand tokens it has to read, up to
 * 75s. A healthy model starts within seconds; a busy one sends nothing for
 * minutes and then often fails anyway.
 */
export function firstReplyFor(estimatedTokens: number): number {
  return Math.min(75_000, 30_000 + Math.round(estimatedTokens / 1000) * 1_000);
}

/**
 * The same while another model at its provider has just sent nothing in time: 20 seconds plus half a second per
 * thousand tokens. Four Gemini models in a row each got 40 to 56 seconds, and the task's first reply came after
 * nearly three minutes.
 */
export function congestedReplyFor(estimatedTokens: number): number {
  return 20_000 + Math.round(estimatedTokens / 2000) * 1_000;
}

/** How long one busy model makes its provider's other models wait less. */
const PROVIDER_BUSY_MEMORY_MS = 5 * 60_000;

export function refOf(entry: RouterEntry): string {
  return `${entry.provider.id}:${entry.model}`;
}

/** refOf plus the entry's label, for messages people read. */
export function nameOf(entry: RouterEntry): string {
  return entry.label ? `${refOf(entry)} (${entry.label})` : refOf(entry);
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ProviderError('aborted', 'aborted'));
    const timer = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }
    function onAbort() {
      clearTimeout(timer);
      reject(new ProviderError('aborted', 'aborted'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function estimateRequestTokens(system: string, messages: Message[], tools: ToolSchema[]): number {
  let tokens = estimateTokens(system) + estimateTokens(JSON.stringify(tools));
  for (const m of messages) {
    tokens += estimateTokens(m.content) + 4 + imageTokens(m);
    if (m.role === 'assistant' && m.toolCalls) tokens += estimateTokens(JSON.stringify(m.toolCalls));
  }
  return tokens;
}

export class ModelRouter {
  private entries: RouterEntry[];
  private cooldownUntil = new Map<RouterEntry, number>();
  private disabled = new Map<RouterEntry, string>();
  /** Smallest request size a provider rejected as too large. */
  private rejectedAt = new Map<RouterEntry, number>();
  private resolved = new Set<RouterEntry>();
  /** Consecutive transient failures, for escalating cooldowns. */
  private failStreak = new Map<RouterEntry, number>();
  /** Busy models by "provider:model", shared by every key that calls them, and how often in a row. */
  private busyUntil = new Map<string, number>();
  /** When a model at each provider was last found busy. */
  private providerBusyAt = new Map<string, number>();
  /** A provider two of whose models were busy in a row: all its models rest until then. */
  private providerOverloadedUntil = new Map<string, number>();
  private busyStreak = new Map<string, number>();
  private now: () => number;
  private sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private maxInlineWaitMs: number;
  private onCall?: (record: CallRecord) => void;
  /** The model that answered this task's last step. */
  private lastGood?: RouterEntry;
  /** The model this task left only because it was busy; it goes back to it when it can answer (see stream). */
  private leftBusy?: RouterEntry;
  /** How often this task has gone back to it. */
  private returns = 0;

  constructor(entries: RouterEntry[], opts: RouterOptions = {}) {
    this.entries = [...entries];
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? defaultSleep;
    this.maxInlineWaitMs = opts.maxInlineWaitMs ?? 20_000;
    this.onCall = opts.onCall;
  }

  get chain(): readonly RouterEntry[] {
    return this.entries;
  }

  /** Live state of every model in the chain (for status displays). */
  status(): EntryStatus[] {
    return this.entries.map((e) => ({
      ref: refOf(e),
      provider: e.provider.id,
      model: e.model,
      label: e.label,
      budget: this.budgetOf(e),
      cooldownMs: Math.max(0, (this.cooldownUntil.get(e) ?? 0) - this.now(), (this.busyUntil.get(refOf(e)) ?? 0) - this.now()),
      disabled: this.disabled.get(e),
    }));
  }

  /** Busy models ("provider:model") and when each may be tried again, to keep across restarts. */
  busyModels(): Record<string, number> {
    const now = this.now();
    return Object.fromEntries([...this.busyUntil].filter(([, until]) => until > now));
  }

  /** Busy models saved by `busyModels`; ones whose time has passed are ignored. */
  restoreBusy(saved: Record<string, number> | undefined): void {
    for (const [ref, until] of Object.entries(saved ?? {})) {
      if (typeof until === 'number' && until > this.now()) this.busyUntil.set(ref, Math.min(until, this.now() + MAX_OVERLOAD_PARK_MS));
    }
  }

  /** Forget cooldowns and disabled flags (e.g. after keys were changed). */
  reset(): void {
    this.lastGood = undefined;
    this.cooldownUntil.clear();
    this.disabled.clear();
    this.rejectedAt.clear();
    this.resolved.clear();
    this.failStreak.clear();
    this.busyUntil.clear();
    this.busyStreak.clear();
  }

  /**
   * Swap the whole chain between runs (keys added, a different tier picked).
   * Entry objects passed in again keep their cooldowns and learned limits, so
   * reuse them rather than rebuilding equivalent ones.
   */
  replaceChain(entries: RouterEntry[]): void {
    this.entries = [...entries];
  }

  get primary(): RouterEntry | undefined {
    return this.entries[0];
  }

  get primaryRef(): string {
    return this.primary ? refOf(this.primary) : '(none)';
  }

  /**
   * Set a model aside until a time the caller knows: a key's day of requests spent, kept across restarts, so a task
   * never starts by trying it (16 Dec: five spent Gemini models were tried in turn at the start of every run).
   */
  setAside(entry: RouterEntry, until: number): void {
    if (until > this.now()) this.cooldownUntil.set(entry, Math.max(this.cooldownUntil.get(entry) ?? 0, until));
  }

  /**
   * Set aside the model that answered the last step, for a while, so another takes the next one: its edits kept failing
   * to go in (20 Dec). Returns its name, or undefined when no step has been answered yet.
   */
  setAsideAnswering(ms: number): string | undefined {
    const entry = this.lastGood;
    if (!entry) return undefined;
    this.setAside(entry, this.now() + ms);
    this.lastGood = undefined;
    if (this.leftBusy === entry) this.leftBusy = undefined;
    return nameOf(entry);
  }

  /** A new task: it starts on the best model again, not on the one the last task ended on. */
  newTask(): void {
    this.lastGood = undefined;
    this.leftBusy = undefined;
    this.returns = 0;
  }

  /** Move a model to the front (the /model command). */
  prefer(entry: RouterEntry): void {
    this.lastGood = undefined;
    this.entries = [entry, ...this.entries.filter((e) => refOf(e) !== refOf(entry))];
    this.disabled.delete(entry);
    this.cooldownUntil.delete(entry);
    this.failStreak.delete(entry);
    this.busyUntil.delete(refOf(entry));
  }

  budgetOf(entry: RouterEntry): number {
    const windowBudget = entry.contextWindow - Math.min(OUTPUT_RESERVE, Math.floor(entry.contextWindow * 0.25));
    const rejected = this.rejectedAt.get(entry);
    return Math.min(windowBudget, entry.maxRequestTokens ?? Infinity, rejected !== undefined ? rejected - 1 : Infinity);
  }

  /** The biggest request any usable model accepts. */
  largestBudget(): number {
    const usable = this.entries.filter((e) => !this.disabled.has(e));
    return usable.length ? Math.max(...usable.map((e) => this.budgetOf(e))) : 0;
  }

  /** Whether a second opinion can come from another provider than the one answering now: a ready model that is not a weak fallback. */
  otherReady(): boolean {
    const last = this.lastGood?.provider.id;
    return this.entries.some((e) => !this.disabled.has(e) && !e.fallback && !this.resting(e) && e.provider.id !== last);
  }

  async *stream(req: Omit<ChatRequest, 'model'>): AsyncGenerator<RouterEvent, AssistantMessage> {
    const estimate = estimateRequestTokens(req.system, req.messages, req.tools);
    const usable = this.entries.filter((e) => !this.disabled.has(e));
    if (!usable.length) {
      throw new AllProvidersFailedError(
        this.entries.map((e) => ({ ref: nameOf(e), error: new ProviderError(this.disabled.get(e) ?? 'disabled', 'auth') })),
      );
    }
    const fitting = usable.filter((e) => this.budgetOf(e) >= estimate);
    if (!fitting.length) throw new ContextTooLargeError(estimate, this.largestBudget());

    const failures: { ref: string; error: ProviderError }[] = [];
    // Ready models first, weak fallbacks after strong ones; cooling models last, waiting for the soonest.
    // A step fixing a repeated error instead waits for a strong model that is cooling before any fallback.
    // Back to the model the task left only because it was busy, when it can answer again: on 14 Nov Gemini was busy
    // for a minute and a whole build stayed on a model that made one call a step (138 steps, 3.06M tokens, where the
    // same scenario on Gemini took 25 steps and 445K). At most MAX_RETURNS times a task, and never after a failure or
    // a limit, so a task does not go back and forth without end (0.6.7: each model reads the whole task afresh).
    const back = !req.otherModel && this.returns < MAX_RETURNS && this.leftBusy && this.leftBusy !== this.lastGood && fitting.includes(this.leftBusy) && !this.resting(this.leftBusy) ? this.leftBusy : undefined;
    // The model that answered the last step goes first while it can answer (a step needing a strong model leaves a fallback).
    const stays = (e: RouterEntry) => (back ? e === back : !req.otherModel && e === this.lastGood && !this.resting(e) && !(req.strong && e.fallback));
    // A second opinion comes from another provider when one can answer: the same model would repeat its own mistake.
    const same = (e: RouterEntry) => (req.otherModel && this.lastGood && e.provider.id === this.lastGood.provider.id ? 4 : 0);
    const rank = (e: RouterEntry) =>
      stays(e) ? -1 : same(e) + (req.strong ? (e.fallback ? 2 : 0) + (this.resting(e) ? 1 : 0) : (this.resting(e) ? 2 : 0) + (e.fallback ? 1 : 0));
    const order = [...fitting].sort((a, b) => rank(a) - rank(b));

    const deferred = new Set<RouterEntry>();
    // Providers that could not be reached at all, one after another. Several of them in a row is this computer's
    // connection, not theirs: going on down the list ends on the weakest model the moment it is back (a real task
    // walked twelve models in seconds and built a portfolio on the free router). Wait for it, then start again.
    let unreachable: RouterEntry[] = [];
    let offlineWaits = 0;
    let strongWaits = 0;
    for (let i = 0; i < order.length; i++) {
      const entry = order[i]!;
      // A step that needs a strong model (a hard task, or a repeated error) waits for the soonest strong one that is
      // only cooling down for a short while, rather than going on with a fallback: in the 0.6.8 release check a page
      // went to a fallback that ignored the page check twice, while the strong models were seconds from answering.
      if (req.strong && entry.fallback && strongWaits < STRONG_WAITS) {
        const soon = order
          .slice(0, i)
          .filter((e) => !e.fallback && !this.disabled.has(e) && this.cooling(e) && !this.busy(e))
          .map((e) => ({ e, wait: (this.cooldownUntil.get(e) ?? 0) - this.now() }))
          .filter((x) => x.wait > 0 && x.wait <= STRONG_WAIT_MS)
          .sort((a, b) => a.wait - b.wait)[0];
        if (soon) {
          strongWaits++;
          yield { type: 'notice', message: `This step needs a strong model, so it waits ${Math.ceil(soon.wait / 1000)}s for ${nameOf(soon.e)} instead of going to a fallback…` };
          await this.sleep(soon.wait, req.signal);
          order.splice(i, 0, soon.e);
          i--;
          continue;
        }
      }
      // A model found busy during this request (through another key) goes after the ready ones.
      if (this.busy(entry) && !deferred.has(entry) && order.slice(i + 1).some((e) => !this.resting(e))) {
        deferred.add(entry);
        order.push(entry);
        continue;
      }
      const wait = (this.cooldownUntil.get(entry) ?? 0) - this.now();
      if (wait > 0) {
        if (wait > 90_000) {
          failures.push({ ref: nameOf(entry), error: new ProviderError(`cooling down for ${Math.ceil(wait / 1000)}s`, 'rate_limit') });
          continue;
        }
        yield { type: 'notice', message: `Every model is cooling down; waiting ${Math.ceil(wait / 1000)}s for ${nameOf(entry)}…` };
        await this.sleep(wait, req.signal);
      }

      const hasAlternative = order.slice(i + 1).some((e) => !this.resting(e));
      if (entry === back) {
        this.returns++;
        this.leftBusy = undefined;
        yield { type: 'notice', message: `${nameOf(entry)} can answer again, so the task goes back to it.` };
      }
      const outcome = yield* this.attempt(entry, req, estimate, hasAlternative);
      if (outcome.ok) {
        if (!req.otherModel) this.lastGood = entry;
        return outcome.message;
      }
      failures.push({ ref: nameOf(entry), error: outcome.error });
      unreachable = isUnreachable(outcome.error) ? [...unreachable, entry] : [];
      const providers = new Set(unreachable.map((e) => e.provider.id)).size;
      if (providers >= OFFLINE_PROVIDERS && offlineWaits < OFFLINE_WAITS_MS.length && i + 1 < order.length) {
        for (const e of unreachable) {
          this.cooldownUntil.delete(e);
          this.failStreak.delete(e);
        }
        const wait = OFFLINE_WAITS_MS[offlineWaits++]!;
        yield {
          type: 'notice',
          message: `${providers} providers in a row could not be reached, so the connection here looks down. Waiting ${Math.round(wait / 1000)}s, then trying ${nameOf(order[0]!)} again…`,
        };
        await this.sleep(wait, req.signal);
        unreachable = [];
        i = -1;
        continue;
      }
      const later = order.slice(i + 1);
      const next = (this.busy(entry) && later.find((e) => !this.resting(e))) || later[0];
      if (next) yield { type: 'notice', message: `${nameOf(entry)} failed (${describe(outcome.error)}); switching to ${nameOf(next)}.` };
    }
    throw new AllProvidersFailedError(failures);
  }

  private cooling(entry: RouterEntry): boolean {
    return (this.cooldownUntil.get(entry) ?? 0) > this.now();
  }

  private busy(entry: RouterEntry): boolean {
    return (this.busyUntil.get(refOf(entry)) ?? 0) > this.now() || (this.providerOverloadedUntil.get(entry.provider.id) ?? 0) > this.now();
  }

  /** Cooling down, or a busy model: tried after every ready one. A busy model is not waited for. */
  private resting(entry: RouterEntry): boolean {
    return this.cooling(entry) || this.busy(entry);
  }

  private parkBusy(entry: RouterEntry): void {
    // The task's own model, left only because its provider was busy: the task goes back to it once it is ready.
    if (entry === this.lastGood || (!this.lastGood && !this.leftBusy)) this.leftBusy ??= entry;
    const ref = refOf(entry);
    const streak = (this.busyStreak.get(ref) ?? 0) + 1;
    this.busyStreak.set(ref, streak);
    this.busyUntil.set(ref, this.now() + Math.min(MAX_OVERLOAD_PARK_MS, OVERLOAD_PARK_MS * 2 ** (streak - 1)));
    // A second model busy at the same provider soon after the first: the provider is overloaded, not the model. Its
    // other models are set aside too (14 Nov: four Gemini models waited on in turn, 39 s + 25 s × 3, before NVIDIA).
    const before = this.providerBusyAt.get(entry.provider.id);
    if (before !== undefined && this.now() - before < PROVIDER_BUSY_MEMORY_MS) this.providerOverloadedUntil.set(entry.provider.id, this.now() + PROVIDER_OVERLOAD_PARK_MS);
    this.providerBusyAt.set(entry.provider.id, this.now());
  }

  /** How long this model may take to start: shorter while another model at its provider has just been busy. */
  private firstReplyWindow(entry: RouterEntry, estimate: number): number {
    const usual = entry.firstReplyMs ?? firstReplyFor(estimate);
    const busyAt = this.providerBusyAt.get(entry.provider.id);
    return busyAt !== undefined && this.now() - busyAt < PROVIDER_BUSY_MEMORY_MS ? Math.min(usual, congestedReplyFor(estimate)) : usual;
  }

  private parkAfterFailure(entry: RouterEntry, kind: ProviderErrorKind): void {
    const base = TRANSIENT_COOLDOWN_MS[kind];
    if (!base) return;
    const streak = (this.failStreak.get(entry) ?? 0) + 1;
    this.failStreak.set(entry, streak);
    this.cooldownUntil.set(entry, this.now() + Math.min(MAX_TRANSIENT_COOLDOWN_MS, base * 2 ** (streak - 1)));
  }

  /** A model that keeps hitting rate limits while others can answer is parked longer each time. */
  private rateLimitCooldown(entry: RouterEntry, retryAfter: number | undefined, hasAlternative: boolean, scope?: 'minute' | 'day'): number {
    // A day's limit parks the model until the provider says, or for hours: waiting on it is never worth it.
    if (scope === 'day') return Math.max(retryAfter ?? 0, DAY_PARK_MS);
    const base = retryAfter ?? 60_000;
    if (!hasAlternative) return base;
    const streak = (this.failStreak.get(entry) ?? 0) + 1;
    this.failStreak.set(entry, streak);
    return Math.max(base, Math.min(MAX_TRANSIENT_COOLDOWN_MS, 15_000 * 2 ** (streak - 1)));
  }

  private async *attempt(
    entry: RouterEntry,
    req: Omit<ChatRequest, 'model'>,
    estimate: number,
    hasAlternative: boolean,
  ): AsyncGenerator<RouterEvent, { ok: true; message: AssistantMessage } | { ok: false; error: ProviderError }> {
    let lastError: ProviderError | undefined;
    for (let attempt = 0; attempt < 3; attempt++) {
      yield { type: 'model', ref: refOf(entry) };
      let emitted = false;
      const startedAt = this.now();
      let usage: CallRecord['usage'];
      const record = (ok: boolean, error?: ProviderError) =>
        this.onCall?.({
          ref: refOf(entry),
          provider: entry.provider.id,
          model: entry.model,
          ok,
          errorKind: error?.kind,
          error: error?.message,
          ms: this.now() - startedAt,
          usage,
          at: startedAt,
        });
      try {
        const temperature = lastError?.kind === 'bad_tool_call' ? 0.2 : entry.temperature;
        const firstReplyMs = hasAlternative ? this.firstReplyWindow(entry, estimate) : undefined;
        const loop = new LoopWatch();
        // Thinking with nothing said or called yet, timed from its first thought: every thought resets the idle timer,
        // so a model could think for minutes (Nemotron Ultra, 2m 38s on one step of a small app, 28 Nov).
        let thinkingSince = 0;
        let answering = false;
        for await (const event of entry.provider.stream({ ...req, model: entry.model, temperature, firstReplyMs })) {
          if ((event.type === 'text' || event.type === 'reasoning') && loop.feed(event.delta)) {
            throw new ProviderError(`${entry.provider.id}: the model wrote the same sentence over and over ("${loop.repeated.slice(0, 60)}")`, 'server');
          }
          if (event.type === 'text' || event.type === 'tool_call') {
            answering = true;
          } else if (event.type === 'reasoning' && !answering) {
            thinkingSince ||= this.now();
            // Another model could take over, and the task is not one held to strong models: set this one aside a while.
            if (hasAlternative && !req.strong && this.now() - thinkingSince > THINK_LIMIT_MS) {
              throw new ProviderError(`${entry.provider.id}: the model thought for over ${THINK_LIMIT_MS / 1000}s without starting its answer`, 'network', { provider: entry.provider.id });
            }
          }
          if (event.type === 'done') {
            this.cooldownUntil.delete(entry);
            this.failStreak.delete(entry);
            this.busyUntil.delete(refOf(entry));
            this.busyStreak.delete(refOf(entry));
            record(true);
            return { ok: true, message: { ...event.message, stop: event.stopReason } };
          }
          if (event.type === 'usage') usage = event.usage;
          if (event.type === 'text' || event.type === 'reasoning') emitted = true;
          yield event;
        }
        throw new ProviderError(`${entry.provider.id}: stream ended early`, 'network');
      } catch (err) {
        const error = err instanceof ProviderError ? err : new ProviderError(String(err), 'network');
        if (error.kind === 'aborted' || req.signal?.aborted) throw new ProviderError('aborted', 'aborted');
        record(false, error);
        if (emitted) yield { type: 'reset' };
        lastError = error;

        switch (error.kind) {
          case 'refusal':
            throw error;
          case 'rate_limit': {
            const retryAfter = error.retryAfterMs;
            // A minute's limit that ends soon: wait once on the same model, even when another could answer, and
            // switch on the second. Every switch started a model cold on the whole history (run 5: 32 switches
            // across 12 models; the 0.6.8 full-stack run 53). All three of Cline, Roo and Kilo wait on the model.
            const short = error.scope !== 'day' && (retryAfter ?? SHORT_WAIT_MS) <= Math.min(this.maxInlineWaitMs, SHORT_WAIT_MS);
            if (short && attempt === 0 && hasAlternative) {
              const wait = retryAfter ?? SHORT_WAIT_MS / 2;
              yield { type: 'notice', message: `${nameOf(entry)} hit its per-minute limit; waiting ${Math.max(1, Math.ceil(wait / 1000))}s on it rather than switching models…` };
              await this.sleep(wait + 250, req.signal);
              continue;
            }
            if (!hasAlternative && error.scope !== 'day' && retryAfter !== undefined && retryAfter <= this.maxInlineWaitMs && attempt < 2) {
              yield { type: 'notice', message: `${nameOf(entry)} rate-limited; retrying in ${Math.max(1, Math.ceil(retryAfter / 1000))}s…` };
              await this.sleep(retryAfter + 250, req.signal);
              continue;
            }
            this.cooldownUntil.set(entry, this.now() + this.rateLimitCooldown(entry, retryAfter, hasAlternative, error.scope));
            return { ok: false, error };
          }
          case 'too_large':
            this.rejectedAt.set(entry, Math.min(this.rejectedAt.get(entry) ?? Infinity, estimate));
            return { ok: false, error };
          case 'bad_tool_call':
            if (attempt < 1) continue;
            return { ok: false, error };
          case 'server':
          case 'network':
            if (!hasAlternative && attempt < 1) {
              await this.sleep(1_500, req.signal);
              continue;
            }
            if (hasAlternative) {
              if (isOverloaded(error)) this.parkBusy(entry);
              else this.parkAfterFailure(entry, error.kind);
            }
            return { ok: false, error };
          case 'bad_request':
            if (hasAlternative) this.parkAfterFailure(entry, error.kind);
            return { ok: false, error };
          case 'model_not_found': {
            const replacement = await this.resolveModel(entry, req.signal);
            if (replacement) {
              yield { type: 'notice', message: `${nameOf(entry)} is unavailable; using ${entry.provider.id}:${replacement} instead.` };
              entry.model = replacement;
              continue;
            }
            this.disabled.set(entry, error.message);
            return { ok: false, error };
          }
          case 'auth':
            this.disabled.set(entry, error.message);
            return { ok: false, error };
          default:
            return { ok: false, error };
        }
      }
    }
    return { ok: false, error: lastError ?? new ProviderError('failed', 'network') };
  }

  private async resolveModel(entry: RouterEntry, signal?: AbortSignal): Promise<string | undefined> {
    if (this.resolved.has(entry) || !entry.prefer?.length) return undefined;
    this.resolved.add(entry);
    try {
      const available = await entry.provider.listModels(signal);
      const pick = pickModel(available, entry.prefer);
      return pick && pick !== entry.model ? pick : undefined;
    } catch {
      return undefined;
    }
  }
}

function describe(error: ProviderError): string {
  if (error.overloaded) return `${/in (\d+)s/.exec(error.message)?.[1] ?? 'no'}s with no reply: busy at the provider`;
  if (isOverloaded(error)) return 'busy at the provider';
  if (error.message.includes('the same sentence over and over')) return 'it wrote the same sentence over and over';
  if (error.message.includes('without starting its answer')) return `it thought for over ${THINK_LIMIT_MS / 1000}s without answering`;
  switch (error.kind) {
    case 'rate_limit':
      return 'rate limit';
    case 'too_large':
      return 'request too large for its free tier';
    case 'auth':
      return 'invalid API key';
    case 'model_not_found':
      return 'model unavailable';
    case 'bad_tool_call':
      return 'malformed tool call';
    case 'server':
      return 'server error';
    case 'network':
      return 'network error';
    case 'bad_request':
      return 'request rejected';
    default:
      return 'error';
  }
}
