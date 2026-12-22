import { describe, expect, it } from 'vitest';
import { needsFolder } from './noFolder';

describe('what needs a folder', () => {
    it('is work on files', () => {
        for (const text of ['build me a snake game', 'can you fix the login bug', 'run my project', 'what does this project do', 'explain app.js', 'i want you to create a portfolio']) {
            expect(needsFolder(text), text).toBe(true);
        }
    });

    it('is not talking or a general question', () => {
        for (const text of ['hi', 'what is react?', 'how are you', 'which model are you', 'difference between let and const', 'can you speak hindi?']) {
            expect(needsFolder(text), text).toBe(false);
        }
    });
});
