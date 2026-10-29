import { describe, expect, it } from 'vitest';
import { CONTINUE_PROMPT } from '../lab/release/job';
import { offerIn, quickReply, unclearReply } from './quickReply';

const fresh = { project: 'zip-chore', hasHistory: false };
const reply = (message: string, context: Parameters<typeof quickReply>[1] = fresh) => {
    const quick = quickReply(message, context);
    return quick && 'reply' in quick ? quick.reply : undefined;
};
const request = (message: string, context: Parameters<typeof quickReply>[1]) => {
    const quick = quickReply(message, context);
    return quick && 'request' in quick ? quick.request : undefined;
};

describe('quickReply', () => {
    it('says hello back at once, in the user’s own word, with the project', () => {
        expect(reply('hi')).toBe('Hi! What should we work on in zip-chore? I can build something new, fix a bug, explain how the code works, or run it for you.');
        expect(reply('Hey there!')).toMatch(/^Hey! /);
        expect(reply('hello bro')).toMatch(/^Hello! /);
        expect(reply('Good morning')).toMatch(/^Good morning! /);
        expect(reply('namaste ji 🙏')).toMatch(/^Namaste! /);
        expect(reply('hi', { project: 'zip-chore', hasHistory: true })).toBe("Hi again! What's next?");
    });

    it('takes a first "ji" as a greeting, not a task (it was run as "Open the folder")', () => {
        expect(reply('ji')).toMatch(/^Hi! What should we work on in zip-chore\?/);
    });

    it('offers to pick up a task left paused, and "yes" then continues it', () => {
        const paused = { project: 'zip-chore', hasHistory: true, paused: 'Build a fully functional web application called PackLight' };
        expect(reply('hi', paused)).toBe('Hi! The last task here, "Build a fully functional web application called PackLight", stopped before it finished. Want me to pick it up?');
        for (const yes of ['yes', 'ok', 'haan ji', 'go ahead', 'Yes please!']) {
            expect(request(yes, paused)).toBe(CONTINUE_PROMPT);
        }
        expect(reply('no', paused)).toMatch(/paused; say continue/);
    });

    it('says when a paused task will pick itself up, and "yes" tries now', () => {
        const waiting = { hasHistory: true, paused: 'Build PackLight', resumeAt: '10:13 PM' };
        expect(reply('hey', waiting)).toBe('Hey! I\'ll pick up "Build PackLight" again on my own at 10:13 PM, once a key is free. Want me to try now instead?');
        expect(request('yes', waiting)).toBe(CONTINUE_PROMPT);
    });

    it('turns a yes to an offer into the request it stands for', () => {
        const offered = { hasHistory: true, lastReply: 'Done! The pricing page now has a yearly switch.\n\nWant me to add a **monthly toggle** too?' };
        expect(offerIn(offered.lastReply)).toBe('add a monthly toggle too');
        for (const yes of ['yes', 'sure', 'ji', 'haan', 'ok do it', 'yep 👍']) {
            expect(request(yes, offered)).toBe('Yes, please go ahead: add a monthly toggle too.');
        }
        expect(reply('no thanks', offered)).toBe("No problem, I'll leave that. Anything else?");
        expect(reply('nahi', offered)).toBe("No problem, I'll leave that. Anything else?");
    });

    it('sends a yes or no to any other question to the agent as the answer', () => {
        const asked = { hasHistory: true, lastReply: 'The seed needs a database. Is MongoDB running on your machine?' };
        expect(request('no', asked)).toBe('no (my answer to your question: "Is MongoDB running on your machine?")');
    });

    it('answers thanks, bye, how are you and who are you', () => {
        expect(reply('thanks!', { hasHistory: true })).toBe("You're welcome! Anything else?");
        expect(reply('Thank you so much')).toBe("You're welcome! What should we work on?");
        expect(reply('bye')).toMatch(/^See you!/);
        expect(reply('how are you?')).toMatch(/^Doing well/);
        expect(reply('kaise ho')).toMatch(/^Doing well/);
        expect(reply('what can you do')).toMatch(/^I'm FreeAgentCoder/);
        expect(reply('ok', { hasHistory: true })).toBe('Sounds good. Anything else?');
        expect(reply('hmm')).toMatch(/^Take your time/);
        expect(reply('?')).toMatch(/^Anything I can help with\?/);
    });

    it('leaves real requests to the agent, however short', () => {
        for (const message of ['test', 'deploy', 'dark mode', 'zip it', 'hi, add a dark mode to the site', 'yes and also add sign-out', 'hello world in python']) {
            expect(quickReply(message, fresh)).toBeUndefined();
        }
        expect(quickReply('hi\nbuild me a portfolio', fresh)).toBeUndefined();
    });

    it('asks what an unclear first message means instead of guessing', () => {
        expect(unclearReply('sdfsdf', 'zip-chore')).toBe('I\'m not sure what you mean by "sdfsdf". What would you like me to do? For example: build something new, fix a bug, or explain how zip-chore works.');
    });
});
