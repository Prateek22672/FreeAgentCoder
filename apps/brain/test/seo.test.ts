import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GET } from '@/app/feed.xml/route';
import { ARTICLES, TOPICS, headingId, relatedTo, type Article } from '@/lib/articles';
import { wordsOf } from '@/lib/articles/art';
import { DESCRIPTION } from '@/lib/site';
import { SAVED, contextWords, freeCodingModels } from '@/lib/openrouterFree';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const slugs = ARTICLES.map((a) => a.slug);

/** Every sentence of a guide, tables and answers included. */
function textOf(article: Article): string[] {
    return [
        article.dek,
        ...article.blocks.flatMap((block) => {
            switch (block.type) {
                case 'ul':
                case 'ol':
                    return block.items;
                case 'table':
                    return [...block.headers, ...block.rows.flat()];
                case 'free-models':
                    return [];
                case 'art':
                    return [...wordsOf(block.art), block.caption ?? ''];
                default:
                    return [block.text];
            }
        }),
        ...article.faq.flatMap((item) => [item.q, item.a]),
    ];
}

const linksIn = (article: Article) => textOf(article).flatMap((text) => [...text.matchAll(/\]\((\/[^\s)]*)\)/g)].map((m) => m[1]!));

describe('what a search result shows', () => {
    it('gives every guide its own address, title, heading and description', () => {
        for (const field of ['slug', 'title', 'h1', 'description'] as const) {
            const values = ARTICLES.map((a) => a[field].toLowerCase());
            expect(new Set(values).size, field).toBe(values.length);
        }
    });

    it.each(ARTICLES.map((a) => [a.slug, a] as const))('%s: title and description fit in a search result', (_slug, article) => {
        expect(article.title.length).toBeLessThanOrEqual(60);
        expect(article.description.length).toBeGreaterThanOrEqual(110);
        expect(article.description.length).toBeLessThanOrEqual(170);
    });

    it('keeps the home page description short enough to be shown whole', () => {
        expect(DESCRIPTION.length).toBeLessThanOrEqual(160);
    });
});

describe('the feed of guides', () => {
    it('lists every guide once, the newest first, in well-formed XML', async () => {
        const text = await GET().text();
        const links = [...text.matchAll(/<guid isPermaLink="true">[^<]*\/([\w-]+)<\/guid>/g)].map((m) => m[1]!);
        expect([...links].sort()).toEqual([...slugs].sort());
        const dates = [...text.matchAll(/<atom:updated>([^<]+)</g)].map((m) => m[1]!);
        expect(dates).toEqual([...dates].sort().reverse());
        expect(text).not.toMatch(/&(?!(?:amp|lt|gt|quot|apos);)/);
        expect(text.match(/<item>/g)).toHaveLength(text.match(/<\/item>/g)!.length);
        expect(text).toContain('rel="hub"');
        expect(text).not.toContain('Invalid Date');
    });
});

describe('links between the pages', () => {
    it('puts every guide in exactly one topic', () => {
        expect(TOPICS.flatMap((topic) => topic.slugs).sort()).toEqual([...slugs].sort());
    });

    it('links to every guide from at least three others', () => {
        const inbound = new Map(slugs.map((slug) => [slug, 0]));
        for (const slug of slugs) {
            const next = relatedTo(slug).map((a) => a.slug);
            expect(next).toHaveLength(6);
            expect(next).not.toContain(slug);
            expect(new Set(next).size).toBe(next.length);
            for (const other of next) inbound.set(other, inbound.get(other)! + 1);
        }
        expect([...inbound].filter(([, count]) => count < 3)).toEqual([]);
    });

    it('has no link inside a guide that leads nowhere', () => {
        const pages = new Set(['/', '/guides', '/install', '/fyxable', '/demo', '/brand', '/privacy', ...slugs.map((slug) => `/${slug}`)]);
        const keys = readFileSync(path.join(root, 'lib/keylinks.ts'), 'utf8');
        for (const article of ARTICLES) {
            for (const link of linksIn(article)) {
                const provider = /^\/go\/([a-z]+)$/.exec(link)?.[1];
                const ok = provider ? new RegExp(`^\\s+${provider}: 'https:`, 'm').test(keys) : pages.has(link);
                expect(ok, `${article.slug} links to ${link}`).toBe(true);
            }
        }
    });

    it('gives each heading on a page its own address', () => {
        for (const article of ARTICLES) {
            const ids = article.blocks.flatMap((b) => (b.type === 'h2' ? [headingId(b.text)] : []));
            expect(ids.every(Boolean), article.slug).toBe(true);
            expect(new Set(ids).size, article.slug).toBe(ids.length);
        }
    });

    it('sends the retired Gemini guide to the one that replaced it', () => {
        expect(slugs).not.toContain('gemini-api-key-vscode');
        expect(readFileSync(path.join(root, 'next.config.mjs'), 'utf8')).toContain("source: '/gemini-api-key-vscode', destination: '/free-gemini-api-key-vs-code', permanent: true");
        expect(slugs).toContain('free-gemini-api-key-vs-code');
    });
});

describe('the live list of free OpenRouter models', () => {
    const model = (over: object) => ({
        id: 'maker/big:free',
        name: 'Maker: Big (free)',
        context_length: 1_048_576,
        created: 1_766_102_400,
        supported_parameters: ['tools', 'temperature'],
        architecture: { input_modalities: ['text', 'image'] },
        ...over,
    });

    it('keeps free models that can use tools, most context first', () => {
        const list = freeCodingModels({
            data: [
                model({ id: 'maker/small:free', name: 'Maker: Small (free)', context_length: 262_144, architecture: { input_modalities: ['text'] } }),
                model({}),
                model({ id: 'maker/paid' }),
                model({ id: '~maker/latest:free' }),
                model({ id: 'maker/no-tools:free', supported_parameters: ['temperature'] }),
            ],
        });
        expect(list).toEqual([
            { id: 'maker/big:free', name: 'Maker: Big', context: 1_048_576, images: true, added: '2025-12-19' },
            { id: 'maker/small:free', name: 'Maker: Small', context: 262_144, images: false, added: '2025-12-19' },
        ]);
    });

    it('is empty, never broken, when the answer is not what was expected', () => {
        for (const body of [null, {}, { data: 'x' }, { data: [null, 5, { id: 'a:free' }] }]) {
            expect(freeCodingModels(body)).toEqual([]);
        }
    });

    it('has a saved list to fall back on, and writes sizes as people say them', () => {
        expect(SAVED.models.length).toBeGreaterThan(5);
        expect(contextWords(1_048_576)).toBe('1M');
        expect(contextWords(262_144)).toBe('262K');
    });
});

// The owner, 24 Dec 2026: one name everywhere. Only the address of the public repository still has the old one in it.
describe('one name', () => {
    it('no page, guide or label says Codeloft', () => {
        const found = ['app', 'components', 'lib'].flatMap((folder) =>
            readdirSync(path.join(root, folder), { recursive: true, encoding: 'utf8' })
                .filter((file) => /\.(tsx?|css)$/.test(file))
                .filter((file) => /(?<!FreeAgentCoder-)codeloft/i.test(readFileSync(path.join(root, folder, file), 'utf8')))
                .map((file) => `${folder}/${file}`),
        );
        expect(found).toEqual([]);
    });
});
