import { describe, expect, it } from 'vitest';
import { mcpTip, type TipInput } from './tips';

const DAY = 24 * 60 * 60 * 1000;
const base: TipInput = { text: '', web: false, suits: { playwright: 'it has screens', github: 'it is on GitHub', supabase: 'it uses Supabase', context7: 'npm' }, connected: new Set(), shown: {}, now: 100 * DAY };

describe('a server suggested in the chat, at the moment it would have helped', () => {
    it('Playwright after work on the app’s screens, in a project with screens', () => {
        const tip = mcpTip({ ...base, text: 'fix the sign in button', web: true });
        expect(tip?.id).toBe('playwright');
        expect(tip?.text).toMatch(/^Tip: connect Playwright and the agent clicks through your app like a person/);
        expect(tip?.text).toMatch(/Downloads a browser the first time\.$/);
    });

    it('the server the task was about comes first', () => {
        expect(mcpTip({ ...base, text: 'add a recipes table to the database', web: true })?.id).toBe('supabase');
        expect(mcpTip({ ...base, text: 'close the issues about login', web: false })?.id).toBe('github');
        expect(mcpTip({ ...base, text: 'how do i use the latest version of zod', web: false })?.id).toBe('context7');
    });

    it('what connecting takes is said up front: a token, or a sign-in in the browser', () => {
        expect(mcpTip({ ...base, text: 'close the issues about login' })?.text).toMatch(/asks for a token once/);
        expect(mcpTip({ ...base, text: 'add a recipes table to the database' })?.text).toMatch(/[Ss]ign/);
    });

    it('never for a server that does not suit the project, is connected, or was suggested before', () => {
        expect(mcpTip({ ...base, suits: {}, text: 'fix the sign in button', web: true })).toBeUndefined();
        expect(mcpTip({ ...base, connected: new Set(['playwright']), text: 'fix the sign in button', web: true })).toBeUndefined();
        expect(mcpTip({ ...base, shown: { playwright: 10 * DAY }, text: 'fix the sign in button', web: true })).toBeUndefined();
        expect(mcpTip({ ...base, text: 'rename the variable x to count' })).toBeUndefined();
    });

    it('no more than one tip a day', () => {
        expect(mcpTip({ ...base, shown: { github: base.now - 2 * 60 * 60 * 1000 }, text: 'fix the sign in button', web: true })).toBeUndefined();
        expect(mcpTip({ ...base, shown: { github: base.now - 2 * DAY }, text: 'fix the sign in button', web: true })?.id).toBe('playwright');
    });
});
