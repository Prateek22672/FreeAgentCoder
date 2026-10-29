import { describe, expect, it } from 'vitest';
import { planStatus } from './planStatus';

const step = (content: string, status: 'pending' | 'in_progress' | 'completed') => ({ content, status });

describe('planStatus', () => {
    it('says nothing for an empty plan', () => {
        expect(planStatus([])).toBeUndefined();
    });

    it('names the step being worked on', () => {
        const status = planStatus([step('Read the page', 'completed'), step('Add the switch', 'completed'), step('Update the cards', 'in_progress'), step('Run the tests', 'pending')]);
        expect(status).toMatchObject({ done: 2, total: 4, finished: false, label: 'Step 3 of 4', detail: 'Update the cards' });
    });

    it('names the next step between steps', () => {
        expect(planStatus([step('Read the page', 'completed'), step('Add the switch', 'pending')])).toMatchObject({ label: 'Step 2 of 2', detail: 'Add the switch' });
        expect(planStatus([step('Read the page', 'pending'), step('Add the switch', 'pending')])).toMatchObject({ done: 0, label: 'Step 1 of 2' });
    });

    it('says the plan is done once every step is', () => {
        expect(planStatus([step('Read the page', 'completed'), step('Add the switch', 'completed')])).toMatchObject({ finished: true, label: 'Plan done', detail: '2 of 2 steps' });
    });
});
