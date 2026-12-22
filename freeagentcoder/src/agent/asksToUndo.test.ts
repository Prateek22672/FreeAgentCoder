import { describe, expect, it } from 'vitest';
import { asksToUndo } from './asksToUndo';

describe('a message asking for the earlier files back', () => {
    it('is one of these', () => {
        for (const text of [
            'Undo changes revert to original as fast as u can',
            'undo',
            'undo everything',
            'please undo all your changes',
            'revert to original',
            'revert it back to how it was',
            'hey, rollback the last changes',
            'undo that',
            'undo everything you did now',
            'restore the original',
        ]) {
            expect(asksToUndo(text), text).toBe(true);
        }
    });

    it('is not work that only mentions undoing', () => {
        for (const text of [
            'add an undo button to the editor',
            'undo the header colour',
            'revert the logo to the old one',
            'restore the database connection',
            'revert to using npm instead of yarn',
            'undo in app.js the last function',
            'the undo is not working, fix it',
            'restore scroll position on back',
        ]) {
            expect(asksToUndo(text), text).toBe(false);
        }
    });
});
