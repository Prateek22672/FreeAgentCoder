import {
    COPILOT_LIMIT,
    GEMINI_429,
    GROQ_KEY,
    LEAKED_KEY,
    NO_LOGIN,
    OLLAMA_AGENT,
    ROUTER_429,
    UNDO_AI,
    VSC_OWN_KEY,
    CLINE_FREE,
} from './errors-and-keys';
import { GEMINI_403, KILO_FREE, LOCALHOST_REFUSED, NPM_SCRIPTS, OLLAMA_PICK, PORT_USED, ROUTER_CODES, ROUTER_POLICY } from './exact-errors';
import { EXISTING_ARTICLES, type Article, type Block } from './existing';
import { FREE_API_LIMITS } from './free-api-limits';
import { GEMINI_KEY } from './gemini-key';
import { LEAVE_LOVABLE } from './leave-lovable';
import { NEW_ARTICLES } from './new';
import { OPEN_SEARCH_ARTICLES } from './open-searches';
import { BOLT_TO_VSCODE, GEMINI_AQ, HTML_GENERATOR, REPLIT_TO_VSCODE, REPO_SAFE, RUN_GITHUB, SITE_BUILDER } from './projects-and-sites';
import { REAL_QUESTION_ARTICLES } from './real-questions';

/** The guides of 25 December 2026 for what people type into Google, by its own suggestions. */
const SEARCHED = [GEMINI_429, ROUTER_429, GEMINI_AQ, COPILOT_LIMIT, LEAKED_KEY, NO_LOGIN, UNDO_AI, GROQ_KEY, VSC_OWN_KEY, OLLAMA_AGENT, RUN_GITHUB, REPO_SAFE, REPLIT_TO_VSCODE, BOLT_TO_VSCODE, SITE_BUILDER, HTML_GENERATOR, CLINE_FREE, ROUTER_POLICY, GEMINI_403, ROUTER_CODES, NPM_SCRIPTS, PORT_USED, LOCALHOST_REFUSED, OLLAMA_PICK, KILO_FREE];

export type { Article, Block };

/** Every guide page, in the order they are linked from the home page. */
export const ARTICLES: Article[] = [...SEARCHED, ...REAL_QUESTION_ARTICLES, ...OPEN_SEARCH_ARTICLES, FREE_API_LIMITS, LEAVE_LOVABLE, GEMINI_KEY, ...NEW_ARTICLES, ...EXISTING_ARTICLES];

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
        id: 'fix',
        title: 'Fix an error or a limit',
        about: 'You were working and it stopped. What the message means, and what to do in the next minute.',
        slugs: [
            'gemini-api-429-resource-exhausted',
            'openrouter-429-provider-returned-error',
            'gemini-api-key-starts-with-aq',
            'copilot-limit-reached-vs-code',
            'api-key-leaked',
            'ai-coding-tools-free-limits-reset',
            'gemini-api-503-overloaded',
            'nvidia-nim-429-slow',
            'groq-vs-code',
            'openrouter-no-endpoints-tool-use',
            'openrouter-no-endpoints-matching-data-policy',
            'openrouter-error-codes',
            'gemini-api-403-permission-denied',
            'multiple-gemini-api-keys',
            'cursor-free-plan-limit-reset',
        ],
    },
    {
        id: 'start',
        title: 'Start using AI in VS Code',
        about: 'New to this? What is free, what the limits really are, and how to begin.',
        slugs: ['how-to-use-ai-in-vs-code-free', 'ai-extension-vs-code-without-login', 'undo-ai-changes-vs-code', 'free-ai-coding-agent-vscode', 'free-ai-coding-agent-unlimited', 'free-ai-coding-agent-for-students'],
    },
    {
        id: 'keys',
        title: 'Free API keys and models',
        about: 'Where to get a free key, what each one allows, and how to use it in your editor.',
        slugs: [
            'free-ai-api-keys-for-coding',
            'free-gemini-api-key-vs-code',
            'free-groq-api-key',
            'use-your-own-api-key-in-vs-code',
            'ollama-vs-code-agent',
            'best-ollama-model-for-coding',
            'nvidia-nim-vs-code',
            'openrouter-free-models-for-coding',
            'free-ai-api-limits',
            'best-free-ai-for-coding',
        ],
    },
    {
        id: 'projects',
        title: 'Open and run a project',
        about: 'From GitHub, Replit, Bolt, AI Studio or Firebase Studio to your own computer, and running there.',
        slugs: ['run-github-project-in-vs-code', 'localhost-refused-to-connect', 'port-3000-already-in-use', 'npm-ps1-cannot-be-loaded-running-scripts-disabled', 'is-github-project-safe', 'download-replit-project-vs-code', 'open-bolt-project-vs-code', 'run-google-ai-studio-app-locally', 'firebase-studio-shutdown-vs-code'],
    },
    {
        id: 'build',
        title: 'Make a website or an app',
        about: 'From one sentence to a page you can download and put online.',
        slugs: ['free-ai-website-builder-no-sign-up', 'free-ai-html-code-generator', 'move-off-lovable-keep-building-free'],
    },
    {
        id: 'switch',
        title: 'Moving from another tool',
        about: 'Honest comparisons, including when to stay where you are.',
        slugs: [
            'gemini-code-assist-alternative-vs-code',
            'is-cline-free',
            'is-kilo-code-free',
            'cline-alternative-vs-code',
            'roo-code-alternative',
            'continue-dev-alternative-vs-code',
            'free-codex-alternative-vs-code',
            'free-copilot-alternative',
            'free-cursor-alternative',
            'free-claude-code-alternative',
        ],
    },
    {
        id: 'understand',
        title: 'Understand a codebase',
        about: 'See how a project is built and what a change would touch.',
        slugs: ['understand-any-github-repo', 'chat-with-github-repo', 'code-change-impact-analysis'],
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
    // Each guide of a topic starts one further on, so the last pages of a small topic get their links too.
    const others = after(all, all.indexOf(slug)).filter((other) => !own.includes(other));
    const start = Math.max(own.indexOf(slug), 0) % Math.max(others.length, 1);
    const far = [...others.slice(start), ...others.slice(0, start)];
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
