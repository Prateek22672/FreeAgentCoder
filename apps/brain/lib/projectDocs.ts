/**
 * The project's own documents (the extension's README and changelog, how it
 * works, the growth plan, deploy notes) split into sections the admin agent
 * can search. The sections live in projectDocs.json, generated from the real
 * files by a test that fails when they drift (UPDATE_DOCS=1 rewrites it).
 */

export interface DocSection {
    source: string;
    heading: string;
    text: string;
}

/** The files the agent knows, relative to the repository root. */
export const DOC_FILES = [
    'freeagentcoder/README.md',
    'freeagentcoder/CHANGELOG.md',
    'docs/how-it-works.md',
    'docs/growth-plan.md',
    'docs/launch-kit.md',
    'docs/DEPLOY.md',
    'docs/DEPLOY-project-brain.md',
];

/** Splits Markdown at its ## and ### headings; long sections are cut so one never crowds out the rest. */
export function splitDocs(files: { source: string; text: string }[], maxChars = 4_000): DocSection[] {
    const out: DocSection[] = [];
    for (const file of files) {
        let heading = file.source;
        let lines: string[] = [];
        const flush = () => {
            const text = lines.join('\n').trim();
            if (text) out.push({ source: file.source, heading, text: text.length > maxChars ? `${text.slice(0, maxChars)}…` : text });
            lines = [];
        };
        for (const line of file.text.replace(/\r\n/g, '\n').split('\n')) {
            const match = /^(#{1,3})\s+(.+)$/.exec(line);
            if (match) {
                flush();
                heading = match[2]!.trim();
            } else {
                lines.push(line);
            }
        }
        flush();
    }
    return out;
}

const words = (text: string) => text.toLowerCase().match(/[a-z0-9][a-z0-9.+-]{1,}/g) ?? [];
const STOP = new Set(['the', 'and', 'for', 'how', 'what', 'does', 'with', 'are', 'is', 'it', 'of', 'to', 'in', 'on', 'a', 'an', 'do', 'we', 'our', 'can', 'why', 'when', 'which', 'about', 'this', 'that']);

/** The sections that share the most words with the query, a heading match counting triple. */
export function searchDocs(sections: DocSection[], query: string, limit = 4): DocSection[] {
    const terms = [...new Set(words(query).filter((w) => !STOP.has(w)))];
    if (!terms.length) return [];
    return sections
        .map((s, i) => {
            const heading = words(s.heading);
            const body = words(s.text);
            const score = terms.reduce((sum, t) => sum + (heading.some((w) => w.startsWith(t)) ? 3 : 0) + Math.min(5, body.filter((w) => w.startsWith(t)).length), 0);
            return { s, score, i };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.i - b.i)
        .slice(0, limit)
        .map((x) => x.s);
}
