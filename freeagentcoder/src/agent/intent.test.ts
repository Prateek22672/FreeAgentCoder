import { describe, expect, it } from 'vitest';
import { asksForSomethingNew, isGeneralQuestion, isSmallTalk } from './intent';

describe('asksForSomethingNew', () => {
    it('is true for requests to make something new', () => {
        expect(asksForSomethingNew('i need a small ppt for presenting this, 12 slides on Nepal floods 2026, a pdf')).toBe(true);
        expect(asksForSomethingNew('Create a simple GenAI project called AI Student Chatbot')).toBe(true);
    });

    it('reads a request typed in a hurry, so the project setup tool is offered', () => {
        // The real request: create_project was never offered, and everything was scaffolded and configured by hand.
        expect(asksForSomethingNew('craete a portfolio website in react and tailwind with best ui ever i want')).toBe(true);
        expect(asksForSomethingNew('biuld a landing page for my bakery')).toBe(true);
        expect(asksForSomethingNew('creat an expense tracker app')).toBe(true);
        // After a spec in the first message: create_project was never offered and thirty files were written by hand.
        expect(asksForSomethingNew('ohk create the whole fullstack project and once done runn t locally fast')).toBe(true);
        expect(asksForSomethingNew('build the complete app now')).toBe(true);
    });

    it('reads a brief by what it asks for first, not by the words that describe the app', () => {
        // The real request, shortened: read as a change because of "this app", it was not given create_project.
        const brief = [
            'Act as an expert product manager and full-stack developer. Build a fully functional web application called "PackLight".',
            '',
            'Target Audience:',
            'The primary users are frequent travelers. The core problem this app solves is optimizing luggage space.',
            'Users can update their trips and fix their packing list before they leave.',
        ].join('\n');
        expect(asksForSomethingNew(brief)).toBe(true);
    });

    it('is false for changes to what is there', () => {
        expect(asksForSomethingNew('fix the login bug in auth.ts')).toBe(false);
        expect(asksForSomethingNew('create a test for my project')).toBe(false);
        expect(asksForSomethingNew('why is the build slow')).toBe(false);
        expect(asksForSomethingNew('In this app, build a new settings page')).toBe(false);
        expect(asksForSomethingNew('Fix the checkout first. Then build a new orders page.\nIt lists every order.')).toBe(false);
    });
});

describe('isGeneralQuestion', () => {
    it('is true for questions about the world', () => {
        for (const q of ['what is a closure in javascript?', 'How does OAuth 2 work', 'difference between TCP and UDP', 'explain big O notation simply']) {
            expect(isGeneralQuestion(q)).toBe(true);
        }
    });

    it('is false for anything about the project, a file or the conversation', () => {
        for (const q of ['explain my project', 'what does main.ts do?', 'why is the build failing', 'how do I run this', 'why did you do that?', 'what is in src/app', 'create a todo app']) {
            expect(isGeneralQuestion(q)).toBe(false);
        }
    });
});

describe('isSmallTalk', () => {
    it('catches greetings, thanks and bare punctuation', () => {
        for (const text of ['hi', 'Hi!', 'hello there', 'hey dude', '.', '?', '👍', 'thanks so much', 'ok', 'good morning', 'how are you?', 'what can you do']) {
            expect(isSmallTalk(text)).toBe(true);
        }
    });

    it('leaves real requests to the agent', () => {
        for (const text of ['hi, fix the login bug', 'thanks, now add tests', 'ok run the build', 'hello world app in python', 'make it dark']) {
            expect(isSmallTalk(text)).toBe(false);
        }
    });
});
