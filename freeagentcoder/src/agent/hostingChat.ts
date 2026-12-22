/**
 * "Host it", in the chat, with no model: the question, the choice of host, the yes before anything is published and
 * the live address are all written from code (the steps themselves are core/node/hosting.ts). Nothing goes online
 * without the person pressing Publish (or typing it).
 */
import { detectSite, HOSTS, hostsFor, lastPublished, preparePublish, publish, type Host, type Plan, type Site } from '@agentic/core/node';

export type Choice = { label: string; detail?: string; prompt: string };

export interface Out {
    say(text: string): void;
    choices(choices: Choice[]): void;
}

export interface HostingHost {
    /** A turn in the chat written from code: no model, no tokens. */
    turn(prompt: string, work: (out: Out) => Promise<void>): Promise<void>;
    /** A question with buttons under a turn that has ended. */
    offer(turnId: string, ask: string, choices: Choice[]): void;
    optedOut(dir: string): boolean;
    optOut(dir: string): void;
    /** For tests. */
    detect?: typeof detectSite;
    prepare?: typeof preparePublish;
    publish?: typeof publish;
    last?: typeof lastPublished;
}

export const HOST_IT = 'Host it';
export const PUBLISH_NOW = 'Publish it now';
export const PUBLISH_CHANGES = 'Publish my changes';
const CANCEL = 'Cancel publishing';
const LATER = 'Not now';
const NEVER = 'Don’t ask about hosting here';
const ELSEWHERE = 'Host it somewhere else';

export type HostingAsk =
    | { kind: 'start'; host?: Host }
    | { kind: 'update' }
    | { kind: 'publish' }
    | { kind: 'cancel' }
    | { kind: 'later' }
    | { kind: 'never' }
    | { kind: 'elsewhere' };

const LEAD = String.raw`(?:(?:ok|okay|yes|now|please|pls|can you|could you)[, ]+)*`;
const ON = String.raw`(?: (?:on|with|to|using) (cloudflare|netlify|vercel)(?: pages| workers)?)?`;
const END = String.raw`(?: (?:now|please|pls|for me))*`;
const THING = String.raw`(?:it|this|that|(?:(?:my|the|this) )?(?:site|website|web ?app|app|page|landing page|project))`;
const START = [
    new RegExp(String.raw`^${LEAD}(?:host|deploy|publish)(?: ${THING})?(?: online| live)?${ON}${END}$`),
    new RegExp(String.raw`^${LEAD}(?:put|make|take) ${THING} (?:online|live)${ON}${END}$`),
    new RegExp(String.raw`^${LEAD}go live${ON}${END}$`),
];
const UPDATE = new RegExp(String.raw`^${LEAD}(?:(?:publish|push) (?:my |the )?(?:changes|update)(?: (?:online|live))?|(?:re-?deploy|re-?publish)(?: ${THING})?|update the (?:live|online|hosted|published) (?:site|website|app))${END}$`);

/** "… and give me the link": the flow gives the address anyway, so it is still only a hosting request. */
const LINK_TAIL = /(?:,? and|,)? (?:then )?(?:give|send|share|show|get)(?: me| us)?(?: an?| the| my)?(?: (?:live|public|online|hosted))?(?: (cloudflare|netlify|vercel))?(?: (?:live|public))? (?:link|url|address)$/;
/** "Give me a live link": asking for a public address is asking to put it online. A plain "give me the link" is not. */
const WANTS_LINK = new RegExp(String.raw`^${LEAD}(?:give|send|share|get|create|make)(?: me| us)?(?: an?| the| my)? (?:(?:live|public|online|hosted) (?:(cloudflare|netlify|vercel) )?|(cloudflare|netlify|vercel) (?:live |public )?)(?:link|url|address)${END}$`);

/** A hosting request, only when that is the whole message: "build a page and deploy it" is a task for the agent. */
export function hostingAsk(text: string): HostingAsk | undefined {
    const said = text.trim().toLowerCase().replace(/[’]/g, "'").replace(/[.!?]+$/, '').replace(/\s+/g, ' ');
    if (said === PUBLISH_NOW.toLowerCase()) return { kind: 'publish' };
    if (said === CANCEL.toLowerCase()) return { kind: 'cancel' };
    if (said === LATER.toLowerCase()) return { kind: 'later' };
    if (said === NEVER.toLowerCase().replace(/’/g, "'")) return { kind: 'never' };
    if (said === ELSEWHERE.toLowerCase()) return { kind: 'elsewhere' };
    if (UPDATE.test(said)) return { kind: 'update' };
    const link = WANTS_LINK.exec(said);
    if (link) {
        const host = (link[1] ?? link[2]) as Host | undefined;
        return { kind: 'start', ...(host ? { host } : {}) };
    }
    const tail = LINK_TAIL.exec(said);
    const asked = tail ? said.slice(0, tail.index) : said;
    for (const pattern of START) {
        const m = pattern.exec(asked);
        const host = (m?.[1] ?? tail?.[1]) as Host | undefined;
        if (m) return { kind: 'start', ...(host ? { host } : {}) };
    }
    return undefined;
}

const hostChoices = (site: Site): Choice[] => [
    ...hostsFor(site).map((host, i) => ({ label: `${HOSTS[host].label}${i === 0 ? ' (recommended)' : ''}`, detail: HOSTS[host].about, prompt: `${HOST_IT} with ${HOSTS[host].label}` })),
    { label: 'Somewhere else', detail: 'Name it and I will set it up with you', prompt: ELSEWHERE },
];

const code = (text: string) => `\n\n\`\`\`\n${text.trim().slice(-1_500)}\n\`\`\``;
const fixIt = (problem: string, detail?: string): Choice => ({
    label: 'Fix it',
    detail: 'The agent reads the problem and fixes it',
    prompt: `Publishing the site failed: ${problem}${detail ? `\n${detail.trim().slice(-800)}` : ''}\nFix this so it can be published.`,
});

export class HostingChat {
    private plan?: { dir: string; plan: Plan };
    /** The offer or question on screen: "Not now" and a cancel belong to it. */
    private asked?: string;
    private elsewhere?: string;
    private abort?: AbortController;
    private readonly offered = new Set<string>();

    constructor(private readonly host: HostingHost) {}

    get running(): boolean {
        return !!this.abort;
    }

    stop(): void {
        this.abort?.abort();
    }

    /** True: answered here. { prompt }: the agent's to do, asked in full. False: not about hosting. */
    async handle(typed: string, dir: string): Promise<boolean | { prompt: string }> {
        const ask = hostingAsk(typed);
        const elsewhere = this.elsewhere;
        this.elsewhere = undefined;
        if (!ask) {
            // The answer to "where?": a few words naming a place.
            return elsewhere === dir && typed.trim().split(/\s+/).length <= 8 ? { prompt: `Put this site online with ${typed.trim()}` } : false;
        }
        const reply = async (text: string) => {
            await this.host.turn(typed, async (out) => out.say(text));
            return true;
        };
        if (ask.kind === 'later' || ask.kind === 'never') {
            // "Not now" answers the question on screen; on its own it is the agent's (or small talk).
            if (ask.kind === 'later' && this.asked !== dir) return false;
            this.asked = undefined;
            if (ask.kind === 'later') return reply('Fine. Say “host it” whenever you want it online.');
            this.host.optOut(dir);
            return reply('Fine, I won’t ask here again. Say “host it” if you change your mind.');
        }
        if (ask.kind === 'cancel') {
            if (!this.plan) return false;
            this.plan = undefined;
            return reply('Nothing was published.');
        }
        if (ask.kind === 'publish') {
            const ready = this.plan?.dir === dir ? this.plan.plan : undefined;
            // A button from an earlier session: what it would have published was never kept.
            if (!ready) return reply('That publish is no longer ready. Say “host it” and it is checked again.');
            this.plan = undefined;
            await this.send(typed, ready);
            return true;
        }
        const site = await (this.host.detect ?? detectSite)(dir);
        // A server, or a folder with no site in it: the agent's to work out.
        if (!site || site.kind === 'server') return false;
        if (site.kind === 'extension') {
            await this.host.turn(typed, async (out) => {
                out.say('A browser extension is not hosted like a site: it goes to the Chrome Web Store as a zip. Zip it, then upload it at chrome.google.com/webstore/devconsole (a one-time developer fee applies).');
                out.choices([{ label: 'Zip it', prompt: 'zip this project' }]);
            });
            return true;
        }
        if (ask.kind === 'elsewhere') {
            this.elsewhere = dir;
            return reply('Where should it go? Name it (GitHub Pages, your own server, anything else) and I will set it up with you.');
        }
        this.asked = dir;
        let host = ask.kind === 'start' ? ask.host : undefined;
        if (ask.kind === 'update') host = (await (this.host.last ?? lastPublished)(site.dir))?.host;
        if (!host) {
            await this.host.turn(typed, async (out) => {
                out.say('Where should it go? All three are free, and the first publish needs no account.');
                out.choices(hostChoices(site));
            });
            return true;
        }
        await this.ready(typed, dir, site, host);
        return true;
    }

    /** Build and check, then ask. Nothing is published here. */
    private async ready(typed: string, dir: string, site: Site, host: Host): Promise<void> {
        this.plan = undefined;
        await this.host.turn(typed, async (out) => {
            const abort = (this.abort = new AbortController());
            try {
                const now = new Date();
                const prepared = await (this.host.prepare ?? preparePublish)(site, host, {
                    signal: abort.signal,
                    onStep: (text) => out.say(text),
                    today: now.toISOString().slice(0, 10),
                    suffix: now.getTime().toString(36).slice(-4),
                });
                if (abort.signal.aborted) return out.say('Stopped. Nothing was published.');
                if (!prepared.ok) {
                    out.say(`${prepared.problem}${prepared.detail ? code(prepared.detail) : ''}`);
                    if (prepared.fixable) out.choices([fixIt(prepared.problem, prepared.detail)]);
                    return;
                }
                const { plan } = prepared;
                this.plan = { dir, plan };
                const { label, terms } = HOSTS[host];
                const what = plan.files ? `${plan.files} file${plan.files === 1 ? '' : 's'}` : 'this app';
                out.say(
                    [
                        `Ready to publish ${what} to **${label}**. This puts the site on the public internet.`,
                        plan.temporary
                            ? `No ${label} account is signed in on this computer, so it is published without one. It stays up ${host === 'vercel' ? 'for a limited time' : 'for 60 minutes'} unless you open the claim link you get, which keeps it on a free account.`
                            : `It goes to the ${label} account signed in on this computer.`,
                        `Publishing means you accept ${label}’s terms: ${terms}`,
                    ].join('\n\n'),
                );
                out.choices([
                    { label: 'Publish', detail: `Puts it on the internet with ${label}`, prompt: PUBLISH_NOW },
                    { label: 'Cancel', prompt: CANCEL },
                ]);
            } catch (error) {
                out.say(`Nothing was published. ${error instanceof Error ? error.message : String(error)}`);
            } finally {
                this.abort = undefined;
            }
        });
    }

    private async send(typed: string, plan: Plan): Promise<void> {
        await this.host.turn(typed, async (out) => {
            const abort = (this.abort = new AbortController());
            try {
                const result = await (this.host.publish ?? publish)(plan, { signal: abort.signal, onStep: (text) => out.say(text) });
                if (!result.ok) {
                    out.say(`${result.problem}${result.detail ? code(result.detail) : ''}`);
                    out.choices([{ label: 'Try again', prompt: `${HOST_IT} with ${HOSTS[plan.host].label}` }, fixIt(result.problem, result.detail)]);
                    return;
                }
                const { home, inner } = result.checked;
                const checked =
                    home >= 200 && home < 400
                        ? inner === undefined
                            ? 'Checked: the page opens.'
                            : inner === 200
                              ? 'Checked: the page opens, and so do its inner addresses.'
                              : `Checked: the page opens, but an inner address answered ${inner}.`
                        : 'The address has not answered yet; a new one can take a few minutes.';
                out.say(
                    [
                        `**It is live:** ${result.url}`,
                        checked,
                        result.claim ? `**Keep it:** open ${result.claim} within ${result.claimWithin ?? 'the time the host gave'} to make it yours. Don’t share that link: whoever opens it gets the site.` : undefined,
                        'How to update it is in HOSTING.md.',
                    ]
                        .filter(Boolean)
                        .join('\n\n'),
                );
            } catch (error) {
                out.say(`Publishing stopped: ${error instanceof Error ? error.message : String(error)}`);
            } finally {
                this.abort = undefined;
            }
        });
    }

    /** After a task that changed a site: ask once a project, unless the person said not to. */
    async offer(dir: string, turnId: string): Promise<void> {
        if (this.offered.has(dir) || this.host.optedOut(dir)) return;
        const site = await (this.host.detect ?? detectSite)(dir);
        if (!site || site.kind === 'server' || site.kind === 'extension') return;
        this.offered.add(dir);
        this.asked = dir;
        const published = await (this.host.last ?? lastPublished)(site.dir);
        this.host.offer(
            turnId,
            published ? 'Put this change online too?' : 'Want me to put it online?',
            [
                published ? { label: 'Publish my changes', detail: published.url, prompt: PUBLISH_CHANGES } : { label: HOST_IT, detail: 'Cloudflare, Netlify or Vercel, free', prompt: HOST_IT },
                { label: 'Not now', prompt: LATER },
                { label: 'Don’t ask for this project', prompt: NEVER },
            ],
        );
    }
}
