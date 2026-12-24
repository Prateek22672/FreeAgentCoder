import { TOPICS, articleBySlug } from '@/lib/articles';
import { GITHUB, MARKETPLACE, PRODUCT, canonical } from '@/lib/site';

export const dynamic = 'force-static';

/** A short plain-text map of the site for AI assistants that look for one (llmstxt.org). */
export function GET(): Response {
    const lines = [
        `# ${PRODUCT}`,
        '',
        '> A free, open-source (MIT) AI coding agent for VS Code. It plans a task, edits files, runs the project’s own checks and fixes what fails. It starts on a free daily trial with no key, then runs on the user’s own free API keys from Google Gemini, Groq, NVIDIA and OpenRouter, and moves to the next key when one reaches its limit.',
        '',
        'It works in VS Code. It does not do inline autocomplete and does not run local models inside VS Code.',
        '',
        '## Get it',
        '',
        `- [VS Code Marketplace](${MARKETPLACE})`,
        `- [Source code](${GITHUB})`,
        `- [Install page](${canonical('/install')})`,
        `- [Demo video](${canonical('/demo')}): one task from a request to tested code, 21 seconds`,
        `- [Logo, pictures and descriptions](${canonical('/brand')})`,
        `- [Privacy](${canonical('/privacy')})`,
    ];
    for (const topic of TOPICS) {
        lines.push('', `## ${topic.title}`, '');
        for (const slug of topic.slugs) {
            const article = articleBySlug(slug);
            if (article) lines.push(`- [${article.h1}](${canonical(`/${slug}`)}): ${article.description}`);
        }
    }
    return new Response(`${lines.join('\n')}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
