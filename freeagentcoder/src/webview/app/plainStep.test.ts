import { describe, expect, it } from 'vitest';
import { plainProblem, plainStep } from './plainStep';

describe("what is still broken on a paused task's card, in plain words (the owner, 28 Nov)", () => {
    it('says which page uses a part its file does not have, instead of the compiler line', () => {
        expect(plainProblem(`src/pages/Home.tsx(1,34): error TS2305: Module '"../components/desk"' has no exported member 'StatCard'.`)).toBe(
            'src/pages/Home.tsx uses StatCard from ../components/desk, which does not have it, so the build stops there.',
        );
        expect(plainProblem(`src/pages/Payments.tsx(3,140): error TS2724: '"../lib/store"' has no exported member named 'FeeRecord'. Did you mean 'getFees'?`)).toBe(
            'src/pages/Payments.tsx uses FeeRecord from ../lib/store, which does not have it, so the build stops there.',
        );
    });

    it('gives the line for other compiler errors, and leaves words that are already plain alone', () => {
        expect(plainProblem("src/pages/Students.tsx(42,7): error TS2304: Cannot find name 'useMemo'.")).toBe('src/pages/Students.tsx (line 42) uses useMemo without bringing it in, so the build stops there.');
        expect(plainProblem('src/App.tsx(9,3): error TS2322: Type \'string\' is not assignable to type \'number\'.')).toBe('src/App.tsx (line 9) passes a value of the wrong shape, so the build stops there.');
        expect(plainProblem('src/App.tsx(9,3): error TS1005: \';\' expected.')).toBe('The build stops at src/App.tsx, line 9.');
        expect(plainProblem('The Save button does nothing on /settings')).toBe('The Save button does nothing on /settings');
    });
});

describe('a step that did not work, in plain words', () => {
    it('says what happened to an edit and what comes next, with no tool words', () => {
        // As the user's habit tracker chat showed it, in red.
        const edit = 'old_string was not found in habit-tracker/client/src/components/Habits.tsx. Its first line matches line 229, but the lines after it differ. The file has:\n229 export function HabitList({';
        expect(plainStep('edit_file', edit)).toBe('The file had changed since it was read, so it reads it again and puts the change in the right place.');
        expect(plainStep('edit_file', 'packlight/server/src/controllers/authController.ts has 88 lines; end_line 89 is past the end.')).toBe('The change was aimed at the wrong lines, so it places it again.');
    });

    it('says what a browser try found', () => {
        const report = (threw: string) => `Loaded http://localhost:5173/login in a browser: no errors.\nYour script threw: ${threw}\nTitle: Habit Tracker · 26 elements in the body.`;
        expect(plainStep('check_page', report('"Habits" never appeared. The page shows: skip to content habit tracker'))).toBe('Tried it in the browser: "Habits" did not show up yet, so it looks into why.');
        expect(plainStep('check_page', report('The address never became http://localhost:5173/dashboard; it is http://localhost:5173/login.'))).toBe('Tried it in the browser: the page did not move on as expected, so it looks into why.');
        expect(plainStep('check_page', report('Nothing to click called "Create New Trip". Buttons and links on the page: My Trips, New Trip.'))).toContain('another name');
        expect(plainStep('check_page', 'Loaded x in a browser: 1 error.\n- The app crashed while drawing this screen, so React Router shows its error page')).toBe('A screen breaks in the browser, so it is fixing that next.');
        expect(plainStep('check_page', 'Not loaded again: http://localhost:5173 was already checked')).toContain('does not load it again');
        // The cause, when using the app broke it (a jewellery desk, 22 Nov).
        expect(
            plainStep('check_page', report('"2000" never appeared. The reason: Pressing "Complete Sale" made the app throw TypeError: onCompleteSale is not a function (handleCheckout, src/components/BillingDesk.jsx near line 175). Fix that code')),
        ).toBe('Tried it in the browser: pressing "Complete Sale" breaks the app, so it fixes that code next.');
    });

    it('never says a tool word', () => {
        const all = [
            plainStep('edit_file', 'old_string appears 2 times'),
            plainStep('check_page', 'Your script threw: page.locator is not available in this check.'),
            plainStep('run_command', 'Not run: TypeScript is not installed in this folder'),
            plainStep('grep', 'Timed out after 120s'),
            plainStep('read_file', 'ENOENT'),
        ];
        for (const line of all) {
            expect(line).not.toMatch(/old_string|script|threw|page\.|ENOENT|npx|exit|tool|error/i);
        }
    });
});
