import { promises as fs } from 'node:fs';
import { homedir } from 'node:os';
import * as path from 'node:path';
import { toolError, type Tool } from '@agentic/core';

/**
 * Skills: how to do a kind of job, written once by the person ("set up Google
 * sign-in our way", "how we deploy"), in the same SKILL.md files Claude Code
 * reads. The agent sees one line per skill and reads the whole of one only
 * when the task is that job, so a long skill costs nothing on other tasks.
 */

export interface Skill {
    name: string;
    description: string;
    file: string;
    /** "project", "yours" (the home folder), or "built-in" (shipped with FreeAgentCoder: the UI rules). */
    scope: 'project' | 'yours' | 'built-in';
}

const MAX_SKILLS = 25;
const MAX_BODY = 12_000;

/** The name and description in a SKILL.md's front matter (--- name: … description: … ---). */
export function frontMatter(text: string): { name?: string; description?: string; body: string } {
    const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
    if (!m) {
        return { body: text };
    }
    const field = (key: string) => {
        const line = new RegExp(`^${key}\\s*:\\s*(.+)$`, 'mi').exec(m[1]!)?.[1]?.trim();
        return line?.replace(/^["']|["']$/g, '');
    };
    return { name: field('name'), description: field('description'), body: m[2]! };
}

async function readDir(dir: string, scope: Skill['scope']): Promise<Skill[]> {
    const out: Skill[] = [];
    for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
        const file = entry.isDirectory() ? path.join(dir, entry.name, 'SKILL.md') : /\.md$/i.test(entry.name) ? path.join(dir, entry.name) : undefined;
        if (!file) {
            continue;
        }
        const text = await fs.readFile(file, 'utf8').catch(() => undefined);
        if (text === undefined) {
            continue;
        }
        const { name, description } = frontMatter(text);
        // Without a description the agent cannot tell when it applies.
        if (description) {
            out.push({ name: (name ?? entry.name.replace(/\.md$/i, '')).trim().slice(0, 60), description: description.slice(0, 240), file, scope });
        }
    }
    return out;
}

/**
 * The project's skills first, then the person's own, then the ones FreeAgentCoder ships (skills/ in the extension: the
 * UI baseline, accessibility, motion, metadata, review and DESIGN.md); one name once, so a person's own ui-baseline
 * replaces ours.
 */
export async function findSkills(root: string | undefined, home = homedir(), builtIn?: string): Promise<Skill[]> {
    // .agents/skills is where `npx skills add <owner/repo>` installs a pack for any agent (21 Nov: a pack installed
    // that way was ignored).
    const dirs: [string, Skill['scope']][] = [
        ...(root
            ? ([
                  [path.join(root, '.freeagentcoder', 'skills'), 'project'],
                  [path.join(root, '.claude', 'skills'), 'project'],
                  [path.join(root, '.agents', 'skills'), 'project'],
              ] as [string, Skill['scope']][])
            : []),
        [path.join(home, '.freeagentcoder', 'skills'), 'yours'],
        [path.join(home, '.claude', 'skills'), 'yours'],
        [path.join(home, '.agents', 'skills'), 'yours'],
        ...(builtIn ? ([[builtIn, 'built-in']] as [string, Skill['scope']][]) : []),
    ];
    const skills: Skill[] = [];
    for (const [dir, scope] of dirs) {
        for (const skill of await readDir(dir, scope)) {
            if (!skills.some((s) => s.name.toLowerCase() === skill.name.toLowerCase())) {
                skills.push(skill);
            }
        }
    }
    return skills.slice(0, MAX_SKILLS);
}

/** What the agent is told: one line per skill. */
export function skillsBlock(skills: Skill[]): string | undefined {
    if (!skills.length) {
        return undefined;
    }
    const own = skills.filter((s) => s.scope !== 'built-in');
    const ours = skills.filter((s) => s.scope === 'built-in');
    return [
        '<skills source="FreeAgentCoder">',
        ...(own.length
            ? ['Skills the person wrote for jobs like this. When the task is one of them, read it first with use_skill and follow it; it wins over your own habits.', ...own.map((s) => `- ${s.name}: ${s.description}`)]
            : []),
        ...(ours.length ? ['Built-in rules for interface work: read the one that fits with use_skill before building or polishing a screen.', ...ours.map((s) => `- ${s.name}: ${s.description}`)] : []),
        '</skills>',
    ].join('\n');
}

export function skillTool(skills: () => Skill[]): Tool<{ name: string }> {
    return {
        name: 'use_skill',
        description: 'Read one of the skills listed in the request: the person\'s own instructions for that kind of job. Follow it.',
        parameters: { type: 'object', properties: { name: { type: 'string', description: 'The skill name as listed' } }, required: ['name'] },
        kind: 'read',
        label: (args) => `Read the skill ${args.name}`,
        async prepare(args) {
            const all = skills();
            const skill = all.find((s) => s.name.toLowerCase() === String(args.name ?? '').trim().toLowerCase());
            if (!skill) {
                return toolError(`There is no skill called "${args.name}". The skills: ${all.map((s) => s.name).join(', ') || 'none'}.`);
            }
            return {
                run: async () => {
                    const text = await fs.readFile(skill.file, 'utf8').catch(() => undefined);
                    if (text === undefined) {
                        return toolError(`The skill ${skill.name} could not be read from ${skill.file}.`);
                    }
                    const body = frontMatter(text).body.trim();
                    return { content: body.length > MAX_BODY ? `${body.slice(0, MAX_BODY)}\n… (the rest of the skill is cut)` : body };
                },
            };
        },
    };
}
