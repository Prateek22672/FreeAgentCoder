import { describe, expect, it } from 'vitest';
import { choosePlaybooks } from './playbooks';
import { chooseSpecialist } from './specialists';
import { isCorrection } from './correction';
import { exchangesFrom, madeUp, parseUnderstanding, settleUnderstanding, understandingBlock, withInputsFrom } from './understand';

/** Requests from real chats that were misread, and what they mean. */
describe('requests that used to be misread', () => {
    const presentation = 'create a presentation on the topic busssinces model evolution of the local store to e commer suppoerred hybrid store';

    it('a presentation about a business model is a document, not a machine-learning task', () => {
        expect(choosePlaybooks(presentation, 'deep', new Set()).map((p) => p.id)).toEqual(['documents']);
        expect(chooseSpecialist(presentation)?.id).not.toBe('data');
    });

    it('an app with a PDF in it is an app, not a document (14 Nov: two jewellery-shop briefs got the documents guide)', () => {
        const ids = (p: string) => choosePlaybooks(p, 'deep', new Set()).map((x) => x.id);
        const brief =
            'Hello bro, I want a single page website. No backend, no database, no authentication, no nothing. Simple front-end page on React, and will be deployed on Vercel. A small bill will be generated in the website, and also a PDF will be generated. Format it nicely to a PDF and send it to the customer.';
        expect(ids(brief)).not.toContain('documents');
        expect(ids(brief)).toContain('web');
        expect(ids('Create a single-page React demo for a 1 gram jewellery shop with inventory, search and a cart. On checkout generate a PDF invoice and open WhatsApp.')).not.toContain('documents');
        expect(ids('Build the complete single-page React application for the shop. You will get: a React project with PDF invoice generation and a WhatsApp receipt link.')).not.toContain('documents');
        // A document that is the thing asked for stays one, even when an app is named after it.
        expect(ids('Create a presentation about our sales')).toEqual(['documents']);
        expect(ids('Generate a PDF report of last month expenses')).toEqual(['documents']);
        expect(ids('create a presentation for the launch of my React app')).toEqual(['documents']);
    });

    it('still knows real machine-learning work', () => {
        expect(chooseSpecialist('train a classification model on churn.csv')?.id).toBe('data');
        expect(choosePlaybooks('build a prediction model for house prices', 'deep', new Set()).length).toBeGreaterThan(0);
    });

    it('the keyword rule still flags "here" with an attachment, which is why understanding now decides', () => {
        // Kept as a record: this rule turned "where to download here" (about Flutter) into building a download button.
        expect(isCorrection('where to download here no download button here?', true, true)).toBe(true);
    });
});

describe('understanding the request', () => {
    it('reads the model reply leniently and keeps every path the user wrote', () => {
        const reply =
            '```json\n{"request":"Install Flutter from the zip, then run the app and give the localhost link","kind":"setup","new_topic":false,"complaint":true,"previous_problem":"told me to install it myself","deliverable":"a localhost link","must_not":["tell the user to install it"],"inputs":[],"question":"","confidence":0.9}\n```';
        const message = 'C:\\Users\\Lenovo\\OneDrive\\Desktop\\py\\test\\wallpaper_app\\flutter_windows_3.47.7-stable.zip\n\ndone\nits your job now';
        const u = withInputsFrom(message, parseUnderstanding(reply)!);
        expect(u.kind).toBe('setup');
        expect(u.complaint).toBe(true);
        expect(u.inputs).toEqual(['C:\\Users\\Lenovo\\OneDrive\\Desktop\\py\\test\\wallpaper_app\\flutter_windows_3.47.7-stable.zip']);
        const block = understandingBlock(u);
        expect(block).toContain('What the user wants now: Install Flutter from the zip');
        expect(block).toContain('do the work yourself instead of telling them to');
    });

    it('a presentation is documents even when the model calls it design', () => {
        const reply = '{"request":"Create a presentation on business model evolution","kind":"design","deliverable":"A PowerPoint (.pptx) presentation","confidence":0.9}';
        expect(settleUnderstanding('create a presentation on the topic …', parseUnderstanding(reply)!).kind).toBe('documents');
        const web = '{"request":"Build web slides with reveal.js","kind":"build","deliverable":"An HTML slide deck","confidence":0.9}';
        expect(settleUnderstanding('make web slides with reveal.js', parseUnderstanding(web)!).kind).toBe('build');
    });

    it('refuses replies that are not the expected JSON', () => {
        expect(parseUnderstanding('Sure! Here is what they want...')).toBeUndefined();
        expect(parseUnderstanding('{"request":"x","kind":"dance"}')).toBeUndefined();
    });

    it('rebuilds the conversation from what the chat showed', () => {
        const ex = exchangesFrom([
            { type: 'turnStart', turnId: 'a', prompt: 'run my app' },
            { type: 'text', turnId: 'a', delta: 'Flu' },
            { type: 'assistant', turnId: 'a', content: 'Flutter is not installed.' },
            { type: 'turnStart', turnId: 'b', prompt: 'you run it' },
        ]);
        expect(ex).toEqual([
            { user: 'run my app', agent: 'Flutter is not installed.' },
            { user: 'you run it', agent: '' },
        ]);
    });

    it('leaves greetings answered here out of the conversation', () => {
        const ex = exchangesFrom([
            { type: 'turnStart', turnId: 'q', prompt: 'hi', quiet: true },
            { type: 'assistant', turnId: 'q', content: 'Hi! What should we work on?' },
            { type: 'turnStart', turnId: 'a', prompt: 'build a portfolio' },
        ]);
        expect(ex).toEqual([{ user: 'build a portfolio', agent: '' }]);
    });
});

describe('an understanding the message does not support', () => {
    const understood = (request: string, deliverable = '') => parseUnderstanding(JSON.stringify({ request, kind: 'chore', deliverable }))!;

    it('is caught when a short message shares no word with it', () => {
        // The real one: "ji", read from the folder's path alone, and the agent ran `code .`.
        expect(madeUp('ji', understood('Open the folder at c:\\Users\\Public\\Documents\\FreeAgentCoder release check\\2026-10-24T17-46\\zip-chore in the workspace', 'a link to the opened folder in VS Code'))).toBe(true);
        expect(madeUp('sdfsdf', understood('Run the project and give the link'))).toBe(true);
    });

    it('lets short real requests through, typos and other forms of a word too', () => {
        expect(madeUp('dark mode', understood('Add a dark mode to the site'))).toBe(false);
        expect(madeUp('deploy', understood('Deploy the project to production'))).toBe(false);
        expect(madeUp('biuld portfolio', understood('Build a portfolio website'))).toBe(false);
        expect(madeUp('ppt on solar', understood('Create a presentation about solar energy', 'a .pptx file'))).toBe(false);
        expect(madeUp('dockerize', understood('Add Docker support to the project'))).toBe(false);
    });

    it('leaves longer messages and paths to the model', () => {
        expect(madeUp('make the hero section feel calmer please', understood('Redesign the landing page header'))).toBe(false);
        expect(madeUp('C:\\Downloads\\flutter.zip', understood('Install Flutter from the downloaded file'))).toBe(false);
    });
});
