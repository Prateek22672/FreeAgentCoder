import { describe, expect, it } from 'vitest';
import { BUILD_PLAN, PLAN_FILE, PLAN_TOOLS, planPrompt, planRequest } from './planMode';

describe('plan mode: asked for, and what it may do', () => {
    it('reads a plan request however it is typed, and leaves other messages alone', () => {
        expect(planRequest('Plan first: a habit tracker with streaks')).toBe('a habit tracker with streaks');
        expect(planRequest('plan it first, an expense app for my team')).toBe('an expense app for my team');
        expect(planRequest('/plan a booking site for a salon')).toBe('a booking site for a salon');
        expect(planRequest('Plan first:')).toBeUndefined();
        expect(planRequest('build a planner app')).toBeUndefined();
        expect(planRequest('what should I plan first?')).toBeUndefined();
    });

    it('reads and looks things up, and writes only through write_file (guarded to the plan)', () => {
        expect(PLAN_TOOLS).toContain('write_file');
        for (const tool of ['edit_file', 'run_command', 'create_project', 'add_resource', 'process']) {expect(PLAN_TOOLS).not.toContain(tool);}
    });

    it('asks for the blueprint the build follows, and builds from the file as it is', () => {
        const prompt = planPrompt('a habit tracker');
        expect(prompt.startsWith('a habit tracker\n\nPlan this first and change nothing in the project yet.')).toBe(true);
        expect(prompt).toContain(`write_file to ${PLAN_FILE}`);
        expect(prompt).toMatch(/2\. Records: [^\n]*add_resource/);
        expect(prompt).toMatch(/6\. Proof: [^\n]*check_api/);
        expect(BUILD_PLAN).toContain('(I may have changed it)');
    });
});
