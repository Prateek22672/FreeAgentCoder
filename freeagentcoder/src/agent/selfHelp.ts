import type { LogEntry, SettingsView } from '../shared/protocol';

/**
 * Questions about FreeAgentCoder itself or the user's own setup ("how many
 * prompts do I have left?", "which key should I add?", "why did it stop?"):
 * answered from their live numbers, read on this computer, and the matching
 * part of the README, instead of from general knowledge.
 */

/** A keyword check for when the understanding step did not run. */
export function isAboutFreeAgentCoder(prompt: string): boolean {
    const text = prompt.trim();
    if (text.split(/\s+/).length > 40) {return false;}
    // About the product by name, or one of its own parts.
    if (/\b(?:free\s*agent\s*coder|freeagentcoder|fyx|crocs(?:\s+security)?|free\s+trial|welcome\s+bonus|bonus\s+tokens?|senior\s+mode|auto[- ]edit\s+mode|project\s+brain)\b/i.test(text)) {return true;}
    // About its own limits, keys or behaviour: "you", "your" or "my" with the agent's own words.
    const own = /\b(?:you|your|my|i)\b/i.test(text);
    const usage = /\b(?:prompts?|requests?|tokens?|quota|limits?)\b[^.?!]{0,40}\b(?:left|remaining|used|today|reset|resets?|run(?:ning)? out|hit)\b|\b(?:how\s+(?:many|much))\b[^.?!]{0,40}\b(?:prompts?|requests?|tokens?|tasks?)\b/i.test(text);
    const keys = /\b(?:which|what|another|more|add|check|why)\b[^.?!]{0,30}\b(?:api\s+)?keys?\b[^.?!]{0,30}\b(?:should|add|works?|working|invalid|limited|need|best|provider)\b/i.test(text);
    const stopped = /\bwhy\s+(?:did|do|does)\s+(?:you|it)\s+(?:stop|fail|pause|quit|keep\s+failing)\b/i.test(text);
    const model = /\b(?:which|what)\s+(?:model|provider)s?\s+(?:are\s+you|do\s+you|did\s+you|am\s+i)\b/i.test(text);
    return own && (usage || keys || stopped || model);
}

const n = (value: number) => Math.round(value).toLocaleString('en-US');
const time = (at: number) => new Date(at).toISOString().slice(11, 16);

/** The user's own FreeAgentCoder, as facts for the model: keys, usage, limits, warnings, suggestions and recent problems. Never a key. */
export function selfReport(input: { settings: SettingsView; logs: LogEntry[]; trial: { on: boolean; bonusClaimed: boolean }; now: number }): string {
    const { settings: s, logs, trial, now } = input;
    const lines: string[] = [];
    lines.push(`FreeAgentCoder ${s.about.version}${s.about.built ? ` (built ${s.about.built.slice(0, 10)})` : ''} in VS Code ${s.about.vscode}.`);
    lines.push(`Model choice: ${s.model === 'auto' ? 'Auto (the best ready model for each task)' : s.model}. Permission mode: ${s.mode}. Fyx (chores with no model): ${s.fyx ? 'on' : 'off'}.`);
    const own = s.keys;
    lines.push('', `Keys: ${s.usableKeys} usable of ${own.length}.`);
    for (const k of own) {
        const state =
            !k.enabled ? 'turned off'
            : k.status === 'invalid' ? `invalid${k.statusDetail ? ` (${k.statusDetail})` : ''}`
            : k.status === 'cooldown' ? `resting after a limit${k.cooldownUntil && k.cooldownUntil > now ? ` until ${time(k.cooldownUntil)} UTC` : ''}`
            : k.status === 'unverified' ? 'not checked yet'
            : 'working';
        const quota = k.quota?.windows
            .filter((w) => w.limit > 0)
            .map((w) => `${n(w.remaining)} of ${n(w.limit)} ${w.dimension}${w.period ? ` a ${w.period}` : ''} left`)
            .join(', ');
        lines.push(
            `- ${k.providerLabel} "${k.label}" (…${k.last4}${k.source !== 'extension' ? `, from ${k.sourceDetail ?? k.source}` : ''}): ${state}; today ${n(k.today.requests)} requests, ${n(k.today.inputTokens + k.today.outputTokens)} tokens${k.today.errors ? `, ${n(k.today.errors)} errors` : ''}${quota ? `; the provider reports ${quota}` : ''}${k.lastError && k.lastErrorAt && now - k.lastErrorAt < 86_400_000 ? `; last error at ${time(k.lastErrorAt)} UTC: ${k.lastError.slice(0, 160)}` : ''}`,
        );
    }
    if (!own.length) {lines.push('- None yet: every task runs on the FreeAgentCoder free trial.');}
    lines.push(
        `Free trial: ${trial.on ? (s.usableKeys ? 'on, as the backup after your own keys' : 'on, and in use (no key of your own)') : 'off'}; welcome bonus ${trial.bonusClaimed ? 'claimed' : 'not claimed'}.`,
    );
    const left = s.overview.promptsLeft;
    lines.push('', `Prompts left today: ${left.value === undefined ? 'unknown (no key reports a daily limit)' : `${left.atLeast ? 'at least ' : 'about '}${n(left.value)}`} (${left.basis})`);
    const today = s.usage.today;
    lines.push(`Today on all keys: ${n(today.requests)} requests, ${n(today.inputTokens + today.outputTokens)} tokens. Last 30 days: ${n(s.usage.month.requests)} requests, ${n(s.usage.month.inputTokens + s.usage.month.outputTokens)} tokens.`);
    const e = s.overview.efficiency;
    if (e.tasks) {lines.push(`Tasks, last 7 days: ${n(e.tasks)}, ${n(e.completed)} finished; on average ${n(e.avgRequests)} requests and ${n(e.avgTokens)} tokens a task.`);}
    if (s.overview.savings.usd30d > 0) {lines.push(`Saved with free keys: about $${s.overview.savings.usd30d.toFixed(2)} in 30 days (${s.overview.savings.basis}).`);}
    for (const c of s.capacity.filter((c) => c.rateLimitsToday > 0)) {lines.push(`${c.label}: hit a rate limit ${n(c.rateLimitsToday)} times today.`);}
    if (s.warnings.length) {lines.push('', 'Warnings shown in Settings:', ...s.warnings.slice(0, 6).map((w) => `- ${w}`));}
    if (s.suggestions.length) {lines.push('', 'Key suggestions shown in Settings:', ...s.suggestions.slice(0, 5).map((x) => `- ${x.title}: ${x.detail}`));}
    const off = s.overview.features.filter((f) => !f.on).map((f) => f.label);
    if (off.length) {lines.push('', `Features turned off: ${off.join(', ')}.`);}
    const recent = logs.filter((l) => now - l.at < 86_400_000).slice(0, 6);
    if (recent.length) {lines.push('', 'Problems in the last 24 hours (Settings → Logs):', ...recent.map((l) => `- ${time(l.at)} UTC · ${l.source}: ${l.message.slice(0, 180)}${l.recovered ? ' (recovered on its own)' : ''}${l.count > 1 ? ` ×${l.count}` : ''}`));}
    return lines.join('\n');
}

/** The README sections that share the most words with the question, for how FreeAgentCoder works. */
export function productNotes(readme: string, question: string, limit = 3, maxChars = 1_800): string {
    const sections: { heading: string; text: string }[] = [];
    let heading = 'FreeAgentCoder';
    let body: string[] = [];
    const flush = () => {
        const text = body.join('\n').replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim();
        if (text) {sections.push({ heading, text: text.length > maxChars ? `${text.slice(0, maxChars)}…` : text });}
        body = [];
    };
    for (const line of readme.replace(/\r\n/g, '\n').split('\n')) {
        const m = /^#{1,3}\s+(.+)$/.exec(line);
        if (m) {
            flush();
            heading = m[1]!.trim();
        } else {body.push(line);}
    }
    flush();
    const STOP = new Set(['the', 'and', 'for', 'how', 'what', 'does', 'with', 'are', 'you', 'your', 'can', 'why', 'which', 'this', 'that', 'have', 'many', 'much', 'free', 'agent', 'coder', 'freeagentcoder']);
    const words = (t: string) => t.toLowerCase().match(/[a-z0-9][a-z0-9-]{2,}/g) ?? [];
    const terms = [...new Set(words(question).filter((w) => !STOP.has(w)))];
    const scored = sections
        .map((s, i) => ({ s, i, score: terms.reduce((sum, t) => sum + (words(s.heading).some((w) => w.startsWith(t)) ? 3 : 0) + Math.min(4, words(s.text).filter((w) => w.startsWith(t)).length), 0) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.i - b.i)
        .slice(0, limit);
    return scored.map(({ s }) => `## ${s.heading}\n${s.text}`).join('\n\n');
}

/** The system prompt for a question about FreeAgentCoder or the user's own setup. */
export function selfSystem(report: string, notes: string): string {
    return [
        'You are FreeAgentCoder, the AI coding agent in this VS Code. The user is asking about FreeAgentCoder itself or their own FreeAgentCoder setup.',
        'Answer from the facts below: their live data, read on their computer just now, and notes from the FreeAgentCoder README. Never guess a number; when the facts do not cover something, say so plainly.',
        'Start with the answer. Give the real numbers. Use a short list, or a small table when comparing keys or providers. Usually under 200 words.',
        'When something needs doing, end with exactly where: Settings → API Keys (add or check keys), Settings → Overview (prompts left, savings), Settings → Health (which keys and models work), Settings → Usage, Settings → Logs, or the model menu under the chat box.',
        'One key per provider account: a second key from the same account shares its limits, so suggest a provider they do not have yet instead. Never ask for an API key in the chat; keys are added in Settings → API Keys, which checks them.',
        'A friendly, capable teammate: warm, plain, short sentences, in the user’s tone and language. No emoji unless the user uses them.',
        '',
        '<your_setup>',
        report,
        '</your_setup>',
        notes ? `\n<readme_notes>\n${notes}\n</readme_notes>` : '',
    ].join('\n');
}
