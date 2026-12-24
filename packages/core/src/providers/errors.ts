/**
 * Every provider failure is normalized into one of these kinds, because the
 * router's recovery depends only on the kind: wait out a rate limit, skip a
 * provider whose free tier can't take a request this big, re-resolve a
 * retired model id, and so on.
 */
export type ProviderErrorKind =
  | 'rate_limit'
  | 'too_large'
  | 'auth'
  | 'model_not_found'
  | 'bad_tool_call'
  | 'server'
  | 'network'
  | 'bad_request'
  | 'refusal'
  | 'aborted';

export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly status?: number;
  readonly retryAfterMs?: number;
  readonly provider?: string;
  /** The model never started answering in time: busy at the provider rather than broken. */
  readonly overloaded?: boolean;
  /**
   * A rate limit's window: a minute's limit ends soon and is worth a short wait on the same model; a day's limit
   * (Gemini's "PerDay" quota, Groq's RPD/TPD, OpenRouter's free models a day) never is (Kilo: "retrying the same
   * capped model is futile").
   */
  readonly scope?: 'minute' | 'day';

  constructor(
    message: string,
    kind: ProviderErrorKind,
    opts: { status?: number; retryAfterMs?: number; provider?: string; overloaded?: boolean; scope?: 'minute' | 'day' } = {},
  ) {
    super(message);
    this.name = 'ProviderError';
    this.kind = kind;
    this.status = opts.status;
    this.retryAfterMs = opts.retryAfterMs;
    this.provider = opts.provider;
    if (opts.overloaded) this.overloaded = true;
    if (opts.scope) this.scope = opts.scope;
  }
}

/**
 * The model is busy at the provider ("high demand", overloaded, no reply in
 * time), which lasts minutes to hours and hits every key that calls it, unlike
 * a dropped connection.
 */
export function isOverloaded(error: ProviderError): boolean {
  if (error.overloaded) return true;
  return error.kind === 'server' && (error.status === 503 || /high demand|overloaded|over capacity|unavailable|try again later/i.test(error.message) || MODEL_DOWN.test(error.message));
}

/**
 * A model that is down at its provider, said with a 400 as if the request were wrong: NVIDIA's "Function id '...':
 * DEGRADED function cannot be invoked" (20-21 Dec, Nemotron 3 Ultra, 34 times in our own runs).
 */
export const MODEL_DOWN = /\bdegraded function\b|\bfunction cannot be invoked\b/i;

/** "7.66s", "2m59.5s", "250ms", "1h2m3s", "34" (seconds). */
export function parseDuration(text: string): number | undefined {
  const s = text.trim().toLowerCase();
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s) * 1000;
  const re = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let total = 0;
  let matched = false;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    matched = true;
    const n = Number(m[1]);
    total += m[2] === 'ms' ? n : m[2] === 's' ? n * 1000 : m[2] === 'm' ? n * 60_000 : n * 3_600_000;
  }
  return matched ? total : undefined;
}

type HeaderBag = { get(name: string): string | null } | Record<string, string | undefined> | undefined;

function header(headers: HeaderBag, name: string): string | undefined {
  if (!headers) return undefined;
  if (typeof (headers as { get?: unknown }).get === 'function') {
    return (headers as { get(n: string): string | null }).get(name) ?? undefined;
  }
  return (headers as Record<string, string | undefined>)[name];
}

export function retryAfterFrom(headers: HeaderBag, message: string): number | undefined {
  const ra = header(headers, 'retry-after');
  if (ra) {
    const n = Number(ra);
    if (Number.isFinite(n)) return n * 1000;
    const date = Date.parse(ra);
    if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  }
  const reset = header(headers, 'x-ratelimit-reset');
  if (reset) {
    const n = Number(reset);
    if (Number.isFinite(n)) {
      if (n > 1e12) return Math.max(0, n - Date.now()); // epoch ms (OpenRouter)
      if (n > 1e9) return Math.max(0, n * 1000 - Date.now()); // epoch s
      return n * 1000;
    }
  }
  for (const name of ['x-ratelimit-reset-requests', 'x-ratelimit-reset-tokens']) {
    const v = header(headers, name);
    const d = v ? parseDuration(v) : undefined;
    if (d !== undefined) return d;
  }
  const m = /(?:try again|retry) in ([\d.]+\s*(?:ms|s|m|h|seconds?)?(?:[\d.]+s)?)/i.exec(message);
  if (m) return parseDuration(m[1]!.replace(/\s*seconds?/, 's').replace(/\s+/g, ''));
  return undefined;
}

export function classify(status: number, code: string, message: string): ProviderErrorKind {
  const m = message.toLowerCase();
  const c = code.toLowerCase();
  if (status === 401 || c.includes('invalid_api_key') || c === 'unauthenticated') return 'auth';
  // An account the provider has switched off is a dead key, not a bad request: Groq answers 400 "Organization has been
  // restricted" (16 Dec), which was parked for a while and tried again later in the same build.
  if (c === 'organization_restricted' || /\b(?:organi[sz]ation|account|project|api key) (?:has been |is |was )?(?:restricted|suspended|disabled|deactivated|banned)\b/.test(m)) return 'auth';
  if (
    status === 413 ||
    c.includes('context_length') ||
    /request too large|context length|context window|maximum context|too many tokens|prompt is too long|reduce the length|input is too long|exceeds the maximum/.test(m)
  ) {
    return 'too_large';
  }
  if (status === 429 || c.includes('rate_limit') || c === 'resource_exhausted') return 'rate_limit';
  if (status === 403) return /quota|rate limit/.test(m) ? 'rate_limit' : 'auth';
  if (
    c === 'tool_use_failed' ||
    /failed to call a function|tool call validation|failed_generation|invalid tool call|invalid tool generation|error parsing tool call|tool_use_failed/.test(m)
  ) {
    return 'bad_tool_call';
  }
  if (
    status === 404 ||
    c.includes('model_not_found') ||
    // NVIDIA's words for a retired model run to 96 characters ("…reached its end of life on 2026-10-03 and is no longer
    // available"): with 80 it read as a rejected request, was cooled for a minute and tried again, 53 times out of 54.
    /model.{0,200}(not found|does not exist|decommissioned|deprecated|retired|end[ -]of[ -]life|no longer (supported|available)|is not supported)|no such model|unknown model|invalid model/.test(m)
  ) {
    return 'model_not_found';
  }
  if (status >= 500 || status === 408 || MODEL_DOWN.test(m)) return 'server';
  return 'bad_request';
}

/** Whether a rate limit is for the day or for a minute, from the provider's own words, when it says. */
export function rateScope(message: string, body: string): 'minute' | 'day' | undefined {
  const text = `${message}\n${body}`;
  if (/PerDay|per[_ ]day|\b(?:RPD|TPD)\b|requests per day|tokens per day|free-models-per-day|daily (?:limit|quota)|limit_rpd|quota exceeded for (?:the )?day/i.test(text)) return 'day';
  if (/PerMinute|per[_ ]minute|\b(?:RPM|TPM)\b|requests per minute|tokens per minute|limit_rpm/i.test(text)) return 'minute';
  return undefined;
}

/** Google's own wait, in the error's details: { "@type": "...RetryInfo", "retryDelay": "17s" } (Roo reads it too). */
export function googleRetryDelay(body: string): number | undefined {
  const m = /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(body);
  return m ? Math.round(Number(m[1]) * 1000) : undefined;
}

export async function errorFromResponse(res: Response, provider: string): Promise<ProviderError> {
  let body = '';
  try {
    body = await res.text();
  } catch {
    // body unreadable
  }
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    json = undefined;
  }
  // Gemini's compat layer sometimes wraps the error in an array.
  const root = (Array.isArray(json) ? json[0] : json) as Record<string, unknown> | undefined;
  const err = (root?.error ?? root) as Record<string, unknown> | string | undefined;
  const said =
    (typeof err === 'string' ? err : (err?.message as string | undefined)) ??
    (root?.message as string | undefined) ??
    (root?.detail as string | undefined) ??
    (body.slice(0, 400) || res.statusText || `HTTP ${res.status}`);
  // OpenRouter says only "Provider returned error" and puts what the provider said beside it: that is the real reason.
  const raw = typeof err === 'object' && err ? (err.metadata as { raw?: unknown } | undefined)?.raw : undefined;
  const message = /^provider returned error\.?$/i.test(said) && typeof raw === 'string' && raw ? `${said}: ${raw.slice(0, 400)}` : said;
  const code = typeof err === 'object' && err ? String(err.code ?? err.type ?? err.status ?? '') : '';
  const kind = classify(res.status, code, message);
  return new ProviderError(`${provider}: ${message}`, kind, {
    status: res.status,
    retryAfterMs: kind === 'rate_limit' ? (retryAfterFrom(res.headers, message) ?? googleRetryDelay(body)) : undefined,
    provider,
    scope: kind === 'rate_limit' ? rateScope(message, body) : undefined,
  });
}

/** Map a thrown fetch/stream error; a user abort always wins. */
export function toProviderError(err: unknown, provider: string, userSignal?: AbortSignal): ProviderError {
  if (userSignal?.aborted) return new ProviderError('aborted', 'aborted', { provider });
  if (err instanceof ProviderError) return err;
  const message = err instanceof Error ? err.message : String(err);
  return new ProviderError(`${provider}: ${message}`, 'network', { provider });
}
