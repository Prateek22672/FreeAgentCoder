import { EXISTING_ARTICLES, type Article, type Block } from './existing';
import { FREE_API_LIMITS } from './free-api-limits';
import { GEMINI_KEY } from './gemini-key';
import { LEAVE_LOVABLE } from './leave-lovable';
import { NEW_ARTICLES } from './new';
import { OPEN_SEARCH_ARTICLES } from './open-searches';

export type { Article, Block };

/** Every guide page, in the order they are linked from the home page. */
export const ARTICLES: Article[] = [...OPEN_SEARCH_ARTICLES, FREE_API_LIMITS, LEAVE_LOVABLE, GEMINI_KEY, ...NEW_ARTICLES, ...EXISTING_ARTICLES];

export function articleBySlug(slug: string): Article | undefined {
    return ARTICLES.find((a) => a.slug === slug);
}

export interface Topic {
    id: string;
    title: string;
    about: string;
    slugs: string[];
}

/**
 * The guides by what the reader came for. The /guides page shows them this way,
 * and each guide links first to the others in its own topic, so a reader (and a
 * search engine) finds the next question close to this one. Every guide is in
 * exactly one topic; test/seo.test.ts checks it.
 */
export const TOPICS: Topic[] = [
    {
        id: 'start',
        title: 'Start using AI in VS Code',
        about: 'New to this? What is free, what the limits really are, and how to begin.',
        slugs: ['how-to-use-ai-in-vs-code-free', 'free-ai-coding-agent-vscode', 'free-ai-coding-agent-unlimited', 'free-ai-coding-agent-for-students'],
    },
    {
        id: 'keys',
        title: 'Free API keys and models',
        about: 'Where to get a free key, what each one allows, and how to use it in your editor.',
        slugs: [
            'free-ai-api-keys-for-coding',
            'free-gemini-api-key-vs-code',
            'nvidia-nim-vs-code',
            'openrouter-free-models-for-coding',
            'free-ai-api-limits',
            'best-free-ai-for-coding',
        ],
    },
    {
        id: 'switch',
        title: 'Moving from another tool',
        about: 'Honest comparisons, including when to stay where you are.',
        slugs: [
            'cline-alternative-vs-code',
            'roo-code-alternative',
            'free-codex-alternative-vs-code',
            'free-copilot-alternative',
            'free-cursor-alternative',
            'free-claude-code-alternative',
            'move-off-lovable-keep-building-free',
        ],
    },
    {
        id: 'understand',
        title: 'Understand a codebase',
        about: 'See how a project is built and what a change would touch.',
        slugs: ['chat-with-github-repo', 'code-change-impact-analysis'],
    },
];

export function topicOf(slug: string): Topic | undefined {
    return TOPICS.find((topic) => topic.slugs.includes(slug));
}

/**
 * The guides to read next. Until 24 December 2026 every page linked to the same
 * first four, so the rest were reachable only from the home page. Counting on
 * from the guide itself, and round to the start, gives each its share of links.
 */
export function relatedTo(slug: string, count = 6): Article[] {
    const after = (slugs: string[], at: number) => [...slugs.slice(at + 1), ...slugs.slice(0, Math.max(at, 0))];
    const own = topicOf(slug)?.slugs ?? [];
    const all = TOPICS.flatMap((topic) => topic.slugs);
    const near = after(own, own.indexOf(slug)).slice(0, count - 2);
    const far = after(all, all.indexOf(slug)).filter((other) => !own.includes(other));
    return [...near, ...far]
        .slice(0, count)
        .map(articleBySlug)
        .filter((article): article is Article => article !== undefined);
}

/** The newest change to any guide: the honest "last changed" date of the pages that list them. */
export function lastChanged(): string {
    return ARTICLES.reduce((latest, article) => (article.updated > latest ? article.updated : latest), '');
}

/** A heading's address on its page, so a search result or a friend can link straight to it. */
export function headingId(text: string): string {
    return text
        .toLowerCase()
        .replace(/[’']/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60);
}
