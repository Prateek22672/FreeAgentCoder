import { describe, expect, it } from 'vitest';
import { HostingChat, hostingAsk, type Choice, type HostingHost } from './hostingChat';

const site = { kind: 'build' as const, dir: '/shop', name: 'shop', output: 'dist', spa: true };
const plan = { site, host: 'cloudflare' as const, temporary: true, cwd: '/shop', command: 'x', files: 3 };

function chat(over: Partial<HostingHost> = {}) {
    const said: string[] = [];
    const buttons: Choice[][] = [];
    const published: unknown[] = [];
    const off = new Set<string>();
    const host: HostingHost = {
        turn: async (_prompt, work) => work({ say: (text) => said.push(text), choices: (choices) => buttons.push(choices) }),
        offer: (_turn, ask, choices) => {
            said.push(ask);
            buttons.push(choices);
        },
        optedOut: (dir) => off.has(dir),
        optOut: (dir) => void off.add(dir),
        detect: async () => site,
        prepare: async () => ({ ok: true, plan }),
        publish: async (ready) => {
            published.push(ready);
            return { ok: true, url: 'https://shop.a.workers.dev', claim: 'https://dash.cloudflare.com/claim-preview?t=1', claimWithin: '60 minutes', checked: { home: 200, inner: 200 } };
        },
        last: async () => undefined,
        ...over,
    };
    return { hosting: new HostingChat(host), said, buttons, published };
}

describe('hostingAsk', () => {
    it('reads a request that is only about hosting', () => {
        for (const text of ['Host it', 'deploy', 'please deploy this', 'can you host my website?', 'put it online', 'make my site live', 'go live', 'publish it now please']) {
            expect(hostingAsk(text), text).toBeDefined();
        }
        expect(hostingAsk('Deploy it on Netlify')).toEqual({ kind: 'start', host: 'netlify' });
        expect(hostingAsk('Host it with Cloudflare')).toEqual({ kind: 'start', host: 'cloudflare' });
        expect(hostingAsk('publish my changes')).toEqual({ kind: 'update' });
    });

    it('reads a request that also asks for the link', () => {
        // Typed by the owner on 22 Dec; both went to the model, which ran the Vercel command line and asked for a login.
        expect(hostingAsk('make it live and give an link')).toEqual({ kind: 'start' });
        expect(hostingAsk('deploy and give vercel link')).toEqual({ kind: 'start', host: 'vercel' });
        expect(hostingAsk('give me a live link')).toEqual({ kind: 'start' });
        expect(hostingAsk('deploy it on netlify and send me the link')).toEqual({ kind: 'start', host: 'netlify' });
        for (const text of ['give me the link', 'give me a link to the docs', 'add a share button and give me the link', 'make the game live and add a score']) {
            expect(hostingAsk(text), text).toBeUndefined();
        }
    });

    it('leaves a task that only mentions hosting to the agent', () => {
        for (const text of ['build a landing page and deploy it', 'how do I deploy this', 'add a deploy script', 'deploy the server to AWS with docker', 'update my site with a new menu', 'publish the npm package']) {
            expect(hostingAsk(text), text).toBeUndefined();
        }
    });
});

describe('HostingChat', () => {
    it('asks where, then asks before publishing, and publishes only on the yes', async () => {
        const { hosting, said, buttons, published } = chat();
        expect(await hosting.handle('host it', '/shop')).toBe(true);
        expect(buttons.at(-1)!.map((c) => c.label)).toEqual(['Cloudflare (recommended)', 'Netlify', 'Vercel', 'Somewhere else']);
        expect(await hosting.handle(buttons.at(-1)![0]!.prompt, '/shop')).toBe(true);
        expect(published).toHaveLength(0);
        expect(said.at(-1)).toContain('public internet');
        expect(said.at(-1)).toContain('for 60 minutes');
        expect(buttons.at(-1)!.map((c) => c.label)).toEqual(['Publish', 'Cancel']);
        await hosting.handle(buttons.at(-1)![0]!.prompt, '/shop');
        expect(published).toEqual([plan]);
        expect(said.at(-1)).toContain('https://shop.a.workers.dev');
        expect(said.at(-1)).toContain('claim-preview');
        // The yes is spent: pressing it again publishes nothing.
        await hosting.handle('Publish it now', '/shop');
        expect(published).toHaveLength(1);
    });

    it('publishes nothing after a cancel', async () => {
        const { hosting, published } = chat();
        await hosting.handle('host it with netlify', '/shop');
        await hosting.handle('Cancel publishing', '/shop');
        await hosting.handle('Publish it now', '/shop');
        expect(published).toHaveLength(0);
    });

    it('offers once, and not where the person said not to', async () => {
        const { hosting, said, buttons } = chat();
        await hosting.offer('/shop', 't1');
        await hosting.offer('/shop', 't2');
        expect(said).toEqual(['Want me to put it online?']);
        expect(await hosting.handle(buttons[0]![2]!.prompt, '/shop')).toBe(true);
        const later = chat({ optedOut: () => true });
        await later.hosting.offer('/shop', 't3');
        expect(later.said).toHaveLength(0);
    });

    it('leaves servers, empty folders and a stray "not now" to the agent', async () => {
        expect(await chat({ detect: async () => ({ ...site, kind: 'server' as const }) }).hosting.handle('deploy it', '/shop')).toBe(false);
        expect(await chat({ detect: async () => undefined }).hosting.handle('deploy it', '/shop')).toBe(false);
        expect(await chat().hosting.handle('Not now', '/shop')).toBe(false);
    });

    it('takes the named place for "somewhere else" to the agent', async () => {
        const { hosting } = chat();
        await hosting.handle('Host it somewhere else', '/shop');
        expect(await hosting.handle('GitHub Pages', '/shop')).toEqual({ prompt: 'Put this site online with GitHub Pages' });
        expect(await hosting.handle('GitHub Pages', '/shop')).toBe(false);
    });

    it('offers to fix a build that failed', async () => {
        const { hosting, buttons } = chat({ prepare: async () => ({ ok: false, problem: 'The build failed, so nothing was published.', detail: 'TS2322', fixable: true }) });
        await hosting.handle('host it on vercel', '/shop');
        expect(buttons.at(-1)![0]!.prompt).toContain('TS2322');
    });
});
