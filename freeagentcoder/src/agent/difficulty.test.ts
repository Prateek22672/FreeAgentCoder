import { describe, expect, it } from 'vitest';
import { gradeTask } from './difficulty';

const deep = (prompt: string, more: Record<string, unknown> = {}) => gradeTask({ tier: 'deep', prompt, ...more });

describe('how hard a task is', () => {
    it('keeps quick work quick, whatever words it uses', () => {
        expect(gradeTask({ tier: 'fast', prompt: 'how does sign-in work in this project?' }).grade).toBe('quick');
    });

    it('grades sign-in, payments, real-time and migrations hard on their own', () => {
        expect(deep('Add Google sign-in to my app').grade).toBe('hard');
        expect(deep('Take payments with Stripe on the pricing page').reason).toMatch(/^Hard: payments/);
        expect(deep('make the scores update in real time').grade).toBe('hard');
        expect(deep('migrate the app from React 17 to React 19').grade).toBe('hard');
        // A short look-and-feel edit that only names one of them is not that work.
        expect(deep('make the login button blue').grade).toBe('standard');
        expect(deep('change the checkout page font to Inter').grade).toBe('standard');
        expect(deep('add dark mode and Google sign-in').grade).toBe('hard');
    });

    it('grades two demanding parts hard together, or one in a build, and leaves ordinary work standard', () => {
        expect(deep('Speed up the dashboard queries and add caching to the database layer').grade).toBe('hard');
        expect(deep('Build a notes app with a database', { kind: 'build' }).grade).toBe('hard');
        expect(deep('Add a database index for the orders table', { kind: 'change' }).grade).toBe('standard');
        expect(deep('Make the hero section bigger and add a contact form', { kind: 'change' })).toEqual({ grade: 'standard', reason: '' });
        expect(deep('Build a landing page for a bakery', { kind: 'build' }).grade).toBe('standard');
    });

    it('grades a new look for a whole finished site hard, and one button standard', () => {
        expect(deep('Improve the UI of this website completely: make it aesthetic and creative. Only change the UI, and make sure nothing breaks.').reason).toMatch(/^Hard: a new look for a finished site/);
        expect(deep('my site looks outdated, give it a makeover').grade).toBe('hard');
        expect(deep('make the button look nicer').grade).toBe('standard');
    });

    it('grades long requests, feature lists, attached specifications and repeated corrections hard', () => {
        expect(deep('Build this:\n- a home page\n- a menu page\n- an about page\n- a contact form').reason).toMatch(/4 things asked for at once/);
        expect(deep(Array.from({ length: 130 }, () => 'word').join(' ')).grade).toBe('hard');
        expect(deep('Build the app in this document', { kind: 'build', attachments: ['requirements.pdf'] }).grade).toBe('hard');
        expect(deep('Fix what is in the screenshot', { kind: 'fix', attachments: ['screen.png'] }).grade).toBe('standard');
        expect(deep('the button is still wrong', { correction: true, correctionsBefore: 1 }).grade).toBe('hard');
        expect(deep('the button is still wrong', { correction: true, correctionsBefore: 0 }).grade).toBe('standard');
        expect(deep('please think carefully about this bug').grade).toBe('hard');
    });

    it('keeps the grade through a follow-up, and a test run standard', () => {
        expect(deep('continue', { followUp: true, previous: 'hard' }).grade).toBe('hard');
        expect(deep('run my tests and fix the failures with the database', { test: true }).grade).toBe('standard');
    });
});
