import 'server-only';
import { ModelRouter, type Message, type RouterEntry, type ToolSchema } from '@agentic/core';
import { adminData } from '@/app/admin/data';
import { recentEvents } from './events';
import { extTrialStats, readExtTrialSettings } from './extTrial';
import { readKeyLinks } from './keylinks';
import { listPool, poolEntries } from './keypool';
import { failingSteps, listResults, readTasks } from './lab';
import { feedbackSummary, kindStats, learningAvailable, listErrors, listFyx, listLessons, modelScores } from './learning';
import { marketplaceStats } from './marketplace';
import { readInstalls, readPeople } from './people';
import { searchDocs, type DocSection } from './projectDocs';
import docs from './projectDocs.json';
import { readRoadmap, roadmapItems } from './roadmap';
import roster from './roster.json';
import { readScore } from './score';
import { readStats } from './stats';

/**
 * The admin agent: answers the owner's questions about FreeAgentCoder from the
 * admin's live data and the project's own documents. Every tool only reads;
 * nothing it can call changes a setting, a key or a record.
 */

const MAX_ROUNDS = 8;
const MAX_RESULT = 14_000;

const days = (v: unknown, fallback: number, max: number) => Math.max(1, Math.min(max, Math.floor(Number(v) || fallback)));

interface AgentTool {
    schema: ToolSchema;
    run: (args: Record<string, unknown>) => Promise<unknown>;
}

const TOOLS: AgentTool[] = [
    {
        schema: { name: 'overview', description: 'The admin Overview: headline numbers, the free trial today and its two-week forecast, and the ranked list of what to do next (act / watch / good), worked out from all the data.', parameters: { type: 'object', properties: {} } },
        run: async () => {
            const d = await adminData({ check: false });
            return {
                marketplace: d.market,
                active: d.stats.active,
                tasks14d: d.stats.daily,
                quality: { score: d.score.score, tasks: d.score.tasks, regularUsers: d.score.regularUsers, tokensPerTask: d.score.tokensPerTask, requestsPerTask: d.score.requestsPerTask },
                trialToday: d.trialDays[0],
                trialSettings: d.trialSettings,
                whatToDoNext: d.actions,
            };
        },
    },
    {
        schema: {
            name: 'people',
            description:
                'People, each counted once whether they used the free trial, their own keys or both (the admin People page): today, this week (Monday 00:00 to Sunday 23:59 India time), last week, the last 30 days with how many different days each person came and the regulars (3+ days), every Monday-to-Sunday week kept with installs gained, and the last 14 days. Use this, not active installs, for "how many users".',
            parameters: { type: 'object', properties: {} },
        },
        run: async () => {
            const market = await marketplaceStats();
            const [p, installs] = await Promise.all([readPeople({ weeksBack: 13 }), readInstalls(market?.installs, { weeksBack: 13 })]);
            return {
                clock: 'Days are midnight to midnight IST; weeks Monday 00:00 to Sunday 23:59 IST.',
                today: p.today,
                thisWeekSoFar: p.thisWeek,
                lastWeekBySameDay: p.lastWeekSoFar,
                last30Days: p.month,
                weeks: p.weeks,
                days: p.days,
                installs: { total: installs.total, weeks: installs.weeks.map(({ week, gained, endTotal, exact }) => ({ week, gained, endTotal, exact })) },
                daysOnUtcListsUntil: p.utcUntil,
            };
        },
    },
    {
        schema: {
            name: 'free_trial',
            description: 'The extension free trial per day, newest first: people, new installs, requests, tokens, who hit the limit, refusals, failures, bonuses, requests that finished a task past the limit, and answers per provider. Plus the trial settings.',
            parameters: { type: 'object', properties: { days: { type: 'integer', description: 'How many days, 1 to 30. Default 14.' } } },
        },
        run: async (a) => ({ settings: await readExtTrialSettings(), days: await extTrialStats(days(a.days, 14, 30)) }),
    },
    {
        schema: { name: 'key_pool', description: 'Every key in the site pool (model keys for the free trial, photo keys for pictures): provider, label, on/off, resting or benched, health with the provider’s message and limits, requests ok/failed today, a custom provider’s models. Never the key itself.', parameters: { type: 'object', properties: {} } },
        run: async () => (await listPool()).map(({ id: _id, ...k }) => k),
    },
    {
        schema: {
            name: 'tasks',
            description: 'Tasks from installs that share counts: active installs, totals, tasks/finished/failed per day (14 days), what stops tasks, tasks per specialist, how many keys people have and from which providers, versions and platforms.',
            parameters: { type: 'object', properties: { days: { type: 'integer', description: 'Period for totals, 1 to 30. Default 30.' } } },
        },
        run: async (a) => {
            const { durable: _d, ...stats } = await readStats(days(a.days, 30, 30));
            return stats;
        },
    },
    {
        schema: { name: 'quality', description: 'The quality score (success, accuracy, checked, efficiency) from regular users over 30 days, with its daily trend.', parameters: { type: 'object', properties: {} } },
        run: () => readScore(30),
    },
    {
        schema: {
            name: 'models',
            description: 'Real results per model (tasks, finished, corrected, steps and tokens, thumbs up/down) and per kind of work, from installs that share; plus thumbs-down reasons.',
            parameters: { type: 'object', properties: { days: { type: 'integer', description: '1 to 30. Default 14.' } } },
        },
        run: async (a) => {
            if (!learningAvailable) return { note: 'Model results need Supabase, which is not connected here.' };
            const n = days(a.days, 14, 30);
            const [scores, kinds, feedback] = await Promise.all([modelScores(n), kindStats(n), feedbackSummary(n)]);
            return { scores, kinds, feedback };
        },
    },
    {
        schema: {
            name: 'events',
            description: 'The event log, newest first: free-trial model failures, keys put to rest, image search problems, lab events. Keys are masked.',
            parameters: {
                type: 'object',
                properties: {
                    days: { type: 'integer', description: '1 to 14. Default 3.' },
                    source: { type: 'string', description: 'Only sources starting with this, e.g. "trial", "pool", "images", "trial:groq".' },
                    level: { type: 'string', enum: ['error', 'warn', 'info'] },
                },
            },
        },
        run: async (a) => {
            const all = await recentEvents(days(a.days, 3, 14), 400);
            const source = typeof a.source === 'string' ? a.source : '';
            const level = typeof a.level === 'string' ? a.level : '';
            const picked = all.filter((e) => (!source || e.source.startsWith(source)) && (!level || e.level === level));
            const bySource: Record<string, number> = {};
            for (const e of picked) bySource[e.source] = (bySource[e.source] ?? 0) + 1;
            return { count: picked.length, bySource, latest: picked.slice(0, 60).map((e) => ({ ...e, at: new Date(e.at).toISOString() })) };
        },
    },
    {
        schema: { name: 'learning', description: 'What installs taught the agent: lessons (pending / approved), recurring error patterns, Fyx chores, with counts.', parameters: { type: 'object', properties: {} } },
        run: async () => {
            if (!learningAvailable) return { note: 'Learning needs Supabase, which is not connected here.' };
            const [lessons, errors, fyx] = await Promise.all([listLessons(), listErrors(), listFyx()]);
            const count = <T extends { status: string }>(rows: T[]) => rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r.status]: (m[r.status] ?? 0) + 1 }), {});
            return { lessons: { byStatus: count(lessons), top: lessons.slice(0, 15) }, errors: { byStatus: count(errors), top: errors.slice(0, 15) }, fyx: { byStatus: count(fyx), top: fyx.slice(0, 15) } };
        },
    },
    {
        schema: { name: 'test_lab', description: 'The test lab: the graded test tasks, the latest runs with their automatic grades and ratings, and the steps failing most.', parameters: { type: 'object', properties: {} } },
        run: async () => {
            const [tasks, results] = await Promise.all([readTasks(), listResults()]);
            return { tasks: tasks.map((t) => ({ id: t.id, title: t.title, category: t.category })), latestRuns: results.slice(0, 20), failing: failingSteps(tasks, results, 14) };
        },
    },
    {
        schema: { name: 'growth', description: 'Marketplace installs, downloads and rating, and which provider key links people clicked (from the extension and the site), 30 days.', parameters: { type: 'object', properties: {} } },
        run: async () => ({ marketplace: await marketplaceStats().catch(() => undefined), keyLinks: await readKeyLinks() }),
    },
    {
        schema: { name: 'roles', description: 'Every role the extension routes work to (small talk, Fyx, quick, build, change, debug, design, documents, readers…): its model chain, effort, tools, method and checks, generated from the routing code.', parameters: { type: 'object', properties: { id: { type: 'string', description: 'One role id for its full detail; leave out for the list.' } } } },
        run: async (a) => {
            const all = roster as { id: string; title: string; purpose?: string }[];
            const one = typeof a.id === 'string' ? all.find((r) => r.id === a.id) : undefined;
            return one ?? all.map((r) => ({ id: r.id, title: r.title, purpose: r.purpose }));
        },
    },
    {
        schema: { name: 'roadmap', description: 'The roadmap: what to do now, test, verify, build next, research and later, with what is ticked done.', parameters: { type: 'object', properties: {} } },
        run: async () => {
            const state = await readRoadmap();
            return roadmapItems(state).map((item) => ({ ...item, done: state.done[item.id] ? new Date(state.done[item.id]!).toISOString().slice(0, 10) : false, note: state.notes[item.id] }));
        },
    },
    {
        schema: {
            name: 'project_docs',
            description: 'Searches the project’s own documents (extension README and changelog, how it works end to end, growth plan, launch kit, deploy notes). Use for how something works, what a version changed, plans and positioning.',
            parameters: { type: 'object', properties: { query: { type: 'string', description: 'Words to look for' } }, required: ['query'] },
        },
        run: async (a) => {
            const found = searchDocs(docs as DocSection[], String(a.query ?? ''), 4);
            return found.length ? found : { note: 'Nothing in the documents matches those words; try others.' };
        },
    },
];

export const SYSTEM = `You are the FreeAgentCoder admin agent: the analyst for the owner of FreeAgentCoder, a free, open-source AI coding agent for VS Code (the Marketplace publisher ID is PrateekKoratala), its site (Project Brain, Fyxable, the guides) and this admin.

How it fits together, end to end: the VS Code extension plans, edits, runs and tests code on the user's own free keys (Gemini, Groq, NVIDIA, OpenRouter, Mistral, Cohere; OpenAI or Anthropic as paid fallbacks), with Fyx doing chores with no model, specialists and playbooks per kind of work, checks before "done", learning from corrections, and make_deck for presentations. Installs with no key run on the free trial: the site's key pool (the admin adds the keys), with a daily allowance per install, a welcome bonus, and extra requests so a running task can finish past the limit. Installs that agree send anonymous counts (tasks, failures, models, lessons), which feed this admin; the free trial's numbers are the site's own and cover everyone who uses it.

How you work:
- Answer from the tools, never from memory or guesses. Call the tools that hold the answer (several at once when useful), then answer. For "how does X work" or "what changed", use project_docs and roles.
- Give the real numbers, with the period they cover (people and weeks are on India time, IST, weeks Monday to Sunday; the trial's and tasks' days are UTC). Say where a number comes from when it matters: the trial and key pool are counted by the site; tasks, models and learning only come from installs that share counts; Marketplace figures are Microsoft's.
- For how many users or people (today, this week, active, regular, trial vs own keys vs both), use the people tool: each person once. The "active" installs in overview and tasks count installs that opened VS Code with counts on, not people who used it; say so if you quote them. Point at /admin/people.
- When data is missing or too thin to trust (under about 20 tasks), say so plainly instead of drawing a conclusion.
- End with what to do, when there is something to do: concrete, in order, pointing at the admin page that does it (/admin/keys for keys and the trial, /admin/models, /admin/learning, /admin/testing for tester runs, /admin/versions for charts per version, /admin/system, /admin/settings).
- You can only read. If asked to change something, say which page and control does it. Never ask for or accept a key in the chat: keys are added on /admin/keys, which tests them before saving.
- One key per provider account. Several accounts on one provider, made to multiply its free quota, break that provider's terms and get banned together, so never advise adding many keys of one provider. For more capacity, advise a provider the pool lacks, a paid key (OpenRouter credits, a cheap paid model), or a lower trial limit; say plainly when the pool already holds several keys of one provider.
- Quote a provider's limits only from the data (key_pool's "published" and "health.limits"), never from memory. A key showing "0 of 0" requests has no plan (a Mistral workspace without its free Experiment plan): it needs the plan turned on, not more keys.
- The free trial's settings (daily cap, per-install and per-network limits, welcome bonus, requests to finish a task) are on /admin/keys under "Extension free trial". /admin/settings holds specialists, the paid tier and the site's own keys.
- Be brief and direct: short paragraphs, bullets, and a table when comparing numbers. Write like a sharp teammate, in the owner's language.`;

export type AgentEvent = { type: 'tool'; name: string; args: Record<string, unknown> } | { type: 'text'; delta: string } | { type: 'reset' } | { type: 'model'; ref: string } | { type: 'done'; model?: string } | { type: 'error'; message: string } | { type: 'saved'; id: string };

/** The pool's model keys, strongest and longest-context first: the agent reads large tool results. */
async function agentRouter(): Promise<ModelRouter | undefined> {
    const order = ['gemini', 'custom', 'nvidia', 'mistral', 'openrouter', 'cerebras', 'groq', 'openai', 'anthropic'];
    const rank = (e: RouterEntry) => {
        const i = order.indexOf(e.provider.id);
        return i < 0 ? order.length : i;
    };
    // Quick: a custom provider answers on its fast model, since one answer here takes several steps.
    const entries = [...(await poolEntries('quick'))].sort((a, b) => rank(a) - rank(b));
    return entries.length ? new ModelRouter(entries) : undefined;
}

async function runTool(name: string, args: Record<string, unknown>): Promise<string> {
    const tool = TOOLS.find((t) => t.schema.name === name);
    if (!tool) return JSON.stringify({ error: `No tool named ${name}.` });
    try {
        const text = JSON.stringify(await tool.run(args));
        return text.length > MAX_RESULT ? `${text.slice(0, MAX_RESULT)}… (cut: ask for fewer days or one item)` : text;
    } catch (error) {
        return JSON.stringify({ error: `The data could not be read: ${(error as Error).message}` });
    }
}

/** Runs one question (with the conversation so far), streaming what it does and says. */
export async function runAdminAgent(history: { role: 'user' | 'assistant'; content: string }[], send: (event: AgentEvent) => void, signal: AbortSignal): Promise<void> {
    const router = await agentRouter();
    if (!router) {
        send({ type: 'error', message: 'No model key in the pool yet. Add one on /admin/keys (a free Gemini key works best here).' });
        return;
    }
    const messages: Message[] = history.map((m) => ({ role: m.role, content: m.content }) as Message);
    const tools = TOOLS.map((t) => t.schema);
    let model: string | undefined;
    for (let round = 0; round < MAX_ROUNDS; round++) {
        const events = router.stream({ system: `${SYSTEM}\n\nToday is ${new Date().toISOString().slice(0, 10)} (UTC).`, messages, tools, signal });
        let next = await events.next();
        while (!next.done) {
            const event = next.value;
            if (event.type === 'text') send({ type: 'text', delta: event.delta });
            else if (event.type === 'reset') send({ type: 'reset' });
            else if (event.type === 'model') {
                model = event.ref;
                send({ type: 'model', ref: event.ref });
            }
            next = await events.next();
        }
        const reply = next.value;
        messages.push(reply);
        if (!reply.toolCalls?.length) {
            send({ type: 'done', model });
            return;
        }
        for (const call of reply.toolCalls) send({ type: 'tool', name: call.name, args: call.args });
        const results = await Promise.all(reply.toolCalls.map((call) => runTool(call.name, call.args)));
        reply.toolCalls.forEach((call, i) => messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: results[i]! }));
    }
    send({ type: 'text', delta: '\n\n(Stopped after looking at the data eight times; ask a narrower question.)' });
    send({ type: 'done', model });
}

export const TOOL_NAMES = TOOLS.map((t) => t.schema.name);
