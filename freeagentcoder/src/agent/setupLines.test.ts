import { describe, expect, it } from 'vitest';
import { estimateTokens } from '@agentic/core';
import { buildBrief, choosePlaybooks, SETUP_KINDS, setupLines } from './playbooks';

const FRONT_END = 'Build a booking app for my pet salon: services, groomers, appointments and a landing page';
const FULL_STACK = 'Build a full-stack notes app with sign-up, sign-in and a database';

function folded(request: string, kind: string): { brief: string; left: string } {
    const playbooks = choosePlaybooks(request, 'deep', new Set());
    const brief = buildBrief(playbooks, false, request);
    const drop = new Set(setupLines(playbooks, request)[kind]);
    return { brief, left: brief.split('\n').filter((line) => !drop.has(line)).join('\n') };
}

describe('the brief once create_project has set the project up', () => {
    it('lists only lines the brief has, word for word, for every kind', () => {
        for (const request of [FRONT_END, FULL_STACK, 'Make a landing page for my bakery']) {
            const playbooks = choosePlaybooks(request, 'deep', new Set());
            const lines = new Set(buildBrief(playbooks, false, request).split('\n'));
            for (const kind of SETUP_KINDS) {
                for (const line of setupLines(playbooks, request)[kind]!) {
                    expect(lines.has(line), `${kind}: ${line.slice(0, 60)}`).toBe(true);
                }
            }
        }
    });

    it('keeps how to work, check and finish; drops setting up and the other stacks', () => {
        const { brief, left } = folded(FRONT_END, 'react');
        expect(left).toContain('3. Work in few, full replies');
        expect(left).toContain('React: pages with React Router 7');
        expect(left).toContain('Check it runs, at a desktop and a phone width');
        expect(left).toContain('## Request');
        for (const gone of ['1. Preflight', '2. Plan with todo_write', 'A portfolio, CV', 'If no stack is named', 'Next.js when', 'Vue, Svelte', 'Tailwind CSS 4']) {
            expect(left).not.toContain(gone);
        }
        // About 700 tokens a request on a front-end build.
        expect(estimateTokens(brief) - estimateTokens(left)).toBeGreaterThan(500);
    });

    it('keeps the advice for the kind that was set up', () => {
        expect(folded(FRONT_END, 'static').left).toContain('If no stack is named');
        expect(folded(FRONT_END, 'static').left).not.toContain('React: pages with React Router 7');
        expect(folded(FRONT_END, 'react:portfolio').left).toContain('A portfolio, CV');
        expect(folded(FRONT_END, 'next').left).toContain('Next.js when');
    });

    it('drops the full-stack setup line but keeps how its parts are checked', () => {
        const { left } = folded(FULL_STACK, 'fullstack');
        expect(left).not.toContain('Start with create_project kind fullstack');
        expect(left).toContain('Check with diagnose');
        expect(left).toContain('MongoDB: the address comes from MONGODB_URI');
    });
});
