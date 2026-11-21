import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findSkills, frontMatter, skillsBlock, skillTool } from './skills';

const SKILL = (name: string, description: string, body = 'Use the starter auth.') => `---\nname: ${name}\ndescription: ${description}\n---\n${body}\n`;

describe('skills', () => {
    it('reads the front matter Claude Code uses', () => {
        expect(frontMatter(SKILL('google-login', 'Add Google sign-in the way we do it'))).toEqual({ name: 'google-login', description: 'Add Google sign-in the way we do it', body: 'Use the starter auth.\n' });
        expect(frontMatter('# just notes')).toEqual({ body: '# just notes' });
    });

    it('finds the project’s skills and the person’s own, project first, each name once', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'fac-skills-'));
        const home = mkdtempSync(path.join(tmpdir(), 'fac-home-'));
        mkdirSync(path.join(root, '.freeagentcoder', 'skills'), { recursive: true });
        mkdirSync(path.join(root, '.claude', 'skills', 'deploy'), { recursive: true });
        mkdirSync(path.join(home, '.freeagentcoder', 'skills'), { recursive: true });
        writeFileSync(path.join(root, '.freeagentcoder', 'skills', 'google-login.md'), SKILL('google-login', 'Add Google sign-in the way we do it'));
        writeFileSync(path.join(root, '.claude', 'skills', 'deploy', 'SKILL.md'), SKILL('deploy', 'How this app is deployed to Render'));
        writeFileSync(path.join(root, '.freeagentcoder', 'skills', 'notes.md'), '# no front matter, so no description');
        writeFileSync(path.join(home, '.freeagentcoder', 'skills', 'deploy.md'), SKILL('deploy', 'My usual deploy'));
        writeFileSync(path.join(home, '.freeagentcoder', 'skills', 'tests.md'), SKILL('tests', 'Write tests with vitest', 'Always vitest.'));
        const skills = await findSkills(root, home);
        expect(skills.map((s) => [s.name, s.scope])).toEqual([
            ['google-login', 'project'],
            ['deploy', 'project'],
            ['tests', 'yours'],
        ]);
        expect(skillsBlock(skills)).toContain('- deploy: How this app is deployed to Render');
        expect(skillsBlock([])).toBeUndefined();

        const tool = skillTool(() => skills);
        const read = async (name: string) => {
            const prepared = await tool.prepare({ name }, {} as never);
            return 'run' in prepared ? prepared.run() : prepared;
        };
        expect((await read('Tests')).content).toBe('Always vitest.');
        expect((await read('nope')).content).toContain('There is no skill called "nope". The skills: google-login, deploy, tests.');
    });

    it('ships the UI rules as built-in skills, after the person’s own, which win on a name', async () => {
        const home = mkdtempSync(path.join(tmpdir(), 'fac-home-'));
        mkdirSync(path.join(home, '.freeagentcoder', 'skills'), { recursive: true });
        writeFileSync(path.join(home, '.freeagentcoder', 'skills', 'ui-baseline.md'), SKILL('ui-baseline', 'My own UI rules'));
        const skills = await findSkills(undefined, home, path.resolve(__dirname, '../../skills'));
        expect(skills.map((s) => [s.name, s.scope])).toEqual([
            ['ui-baseline', 'yours'],
            ['design-md', 'built-in'],
            ['ui-accessibility', 'built-in'],
            ['ui-metadata', 'built-in'],
            ['ui-motion', 'built-in'],
            ['ui-review', 'built-in'],
        ]);
        const block = skillsBlock(skills)!;
        expect(block).toContain('- ui-baseline: My own UI rules');
        expect(block).toContain('Built-in rules for interface work');
        // Each line short: the block goes into every request.
        expect(skills.every((s) => s.description.length <= 240)).toBe(true);
        const tool = skillTool(() => skills);
        const prepared = await tool.prepare({ name: 'ui-accessibility' }, {} as never);
        const read = 'run' in prepared ? await prepared.run() : prepared;
        expect(read.content).toContain('icon-only button gets aria-label');
        expect(read.content).toContain('MIT');
    });
});
