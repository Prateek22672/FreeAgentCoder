import { describe, expect, it } from 'vitest';
import { choosePlaybooks } from './playbooks';
import { gradeTask } from './difficulty';
import { frontEndOnly, withoutLater, withoutRuledOut } from './ruledOut';
import { matchLibrary } from './references';
import type { RemoteReference } from './remoteConfig';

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

    it('rules out an admin too: a café QR menu with "no admin or login" got the dashboard and sign-in guides (17 Dec)', () => {
        const cafe = 'Make a QR menu for my cafe. Customers add items to an order and send it on WhatsApp with their table number. Just the menu page, no admin or login.';
        expect(withoutRuledOut(cafe)).not.toMatch(/admin|login/i);
        expect(withoutRuledOut('a booking page without an admin panel or accounts')).not.toMatch(/admin|accounts/i);
        const names = matchLibrary(cafe).blueprints.map((b) => b.name);
        expect(names.join(' | ')).not.toMatch(/dashboard|login|sign-up/i);
        // Asked for, it is still read.
        expect(withoutRuledOut('a shop with an admin panel')).toBe('a shop with an admin panel');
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

describe('what a request says comes later is not this task (15 Nov)', () => {
    const LATER =
        'After receiving the complete requirements and finalizing the deal, we will build the entire full-stack application with backend server and everything, whatever is needed, and also one thing.';
    const NOW = 'So the demo starts by having a dashboard where all the items are listed. And this demo will be shown in the mobile phone, so make sure it looks the best in the mobile phone.';

    it('drops the sentence about building the full app later, and keeps what happens after a step in the app', () => {
        expect(withoutLater(`${NOW} ${LATER}`)).not.toMatch(/full-stack|backend/);
        expect(withoutLater(`${NOW} ${LATER}`)).toContain('mobile phone');
        const step = 'After he adds items to the cart, the cart will show the final price. Later the bill will show the GST.';
        expect(withoutLater(step)).toBe(step);
    });

    it('brings in neither the backend guide nor the native-app design for the owner\'s front-end brief', () => {
        const library: RemoteReference[] = [
            { id: 'backend-roles', kind: 'blueprint', name: 'Backend with users, roles and records', tags: ['backend', 'server', 'database', 'users', 'roles', 'records', 'full-stack'], points: ['A server with roles.'] },
        ];
        const matched = matchLibrary(`${BRIEF} ${NOW} ${LATER}`, library);
        expect(matched.blueprints.map((b) => b.name)).not.toContain('Backend with users, roles and records');
        // A front end only that names records and a log (rc2 release check, 22 Nov): never a server's guide.
        const upgrade = matchLibrary('Upgrade this existing shop app. Returns: record the refund as cash or UPI. Log every sale, stock change and return in the activity log. Front end only, saved in the browser.', library);
        expect(upgrade.blueprints.map((b) => b.name)).not.toContain('Backend with users, roles and records');
        expect(matched.designs.map((d) => d.name)).not.toContain('Native-feeling mobile app (iOS and Material conventions)');
        // A real native app still gets it.
        expect(matchLibrary('Build a React Native app with Expo for my gym members, with a clean mobile UI').designs.map((d) => d.id)).toContain('native-mobile');
    });
});
