import { describe, expect, it } from 'vitest';
import { choosePlaybooks } from './playbooks';
import { gradeTask } from './difficulty';
import { frontEndOnly, withoutRuledOut } from './ruledOut';

const BRIEF =
    'Hello bro, I want a single page website. No backend, no database, no authentication, no nothing. Simple front-end page on React, and will be deployed on Vercel. A small bill will be generated in the website, and also a PDF will be generated, with GST and a WhatsApp e-receipt; the inventory should minus the items which are billed out.';

describe('what a request rules out is not what it asks for (15 Nov)', () => {
    it('takes out the parts after a "no", one by one or in a list', () => {
        expect(withoutRuledOut('No backend, no database, no authentication, no nothing.')).not.toMatch(/backend|database|authentication/i);
        expect(withoutRuledOut('a habit tracker without login or a server')).not.toMatch(/login|server/i);
        expect(withoutRuledOut("we don't need a database and auth")).not.toMatch(/database|auth/i);
        // Other "no"s are left alone.
        expect(withoutRuledOut('no bugs, without errors')).toBe('no bugs, without errors');
        expect(withoutRuledOut('build it with login and a database')).toBe('build it with login and a database');
    });

    it('knows a front end only', () => {
        expect(frontEndOnly(BRIEF)).toBe(true);
        expect(frontEndOnly('a static site for my bakery')).toBe(true);
        expect(frontEndOnly('a todo app with a database and login')).toBe(false);
    });

    it('the jewellery brief is a web app of normal difficulty, not a hard full-stack one with sign-in and payments', () => {
        const ids = choosePlaybooks(BRIEF, 'deep', new Set()).map((p) => p.id);
        expect(ids).not.toContain('fullstack');
        expect(ids).toContain('web');
        const grade = gradeTask({ tier: 'deep', prompt: BRIEF, kind: 'build' } as never);
        expect(grade.reason).not.toMatch(/sign-in|payments/);
        // Real payments are still hard.
        expect(gradeTask({ tier: 'deep', prompt: 'add Razorpay payments to the shop', kind: 'change' } as never).grade).toBe('hard');
        expect(gradeTask({ tier: 'deep', prompt: 'build a shop with login', kind: 'build' } as never).grade).toBe('hard');
    });
});
