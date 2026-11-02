'use server';

import { revalidatePath } from 'next/cache';
import { finishUpload, startUpload, testerSignIn, testerSignOut, uploadActor } from '@/lib/testing';
import { parseAnswers } from '@/lib/testRules';

export interface TesterSignInState {
    error?: string;
}

const SIGN_IN_MESSAGES = {
    wrong: 'That code is not right. Check it with whoever gave it to you.',
    locked: 'Too many tries. Please try again in an hour.',
    unset: 'Testing is not switched on yet on this site.',
    empty: 'Type your tester code.',
};

export async function testerSignInAction(_state: TesterSignInState | undefined, form: FormData): Promise<TesterSignInState> {
    const code = String(form.get('code') ?? '').slice(0, 64);
    if (!code.trim()) return { error: SIGN_IN_MESSAGES.empty };
    const result = await testerSignIn(code);
    if (result !== 'ok') return { error: SIGN_IN_MESSAGES[result] };
    revalidatePath('/testers', 'layout');
    return {};
}

export async function testerSignOutAction(): Promise<void> {
    await testerSignOut();
    revalidatePath('/testers', 'layout');
}

export type StartUploadResult = { id: string; uploadUrl: string } | { error: string };
export type FinishUploadResult = { id: string } | { error: string };

const NOT_SIGNED_IN = 'Your sign-in has ended. Refresh the page and sign in again; your zip is not lost.';
const STORAGE_TROUBLE = 'The upload could not start because storage did not answer. Please try again in a minute.';

/**
 * Checks everything about an upload before a byte moves, then gives the browser
 * a link that accepts this one file. The answers are checked here too, so nobody
 * waits for a big upload to hear they missed a rating.
 */
export async function startUploadAction(input: { version: unknown; taskId: unknown; fileName: unknown; bytes: unknown; answers: unknown; asOwner?: unknown }): Promise<StartUploadResult> {
    const actor = await uploadActor(input.asOwner === true);
    if (!actor) return { error: NOT_SIGNED_IN };
    const answers = parseAnswers((input.answers ?? {}) as Record<string, unknown>);
    if ('error' in answers) return answers;
    try {
        return await startUpload(actor, input);
    } catch (error) {
        console.error('[testing] start upload:', error instanceof Error ? error.message : error);
        return { error: STORAGE_TROUBLE };
    }
}

/** Records the run once the zip has arrived. */
export async function finishUploadAction(input: { id: unknown; answers: unknown; asOwner?: unknown }): Promise<FinishUploadResult> {
    const actor = await uploadActor(input.asOwner === true);
    if (!actor) return { error: NOT_SIGNED_IN };
    try {
        const result = await finishUpload(actor, input.id, (input.answers ?? {}) as Record<string, unknown>);
        if ('id' in result) {
            revalidatePath('/testers', 'layout');
            revalidatePath('/admin/testing');
        }
        return result;
    } catch (error) {
        console.error('[testing] finish upload:', error instanceof Error ? error.message : error);
        return { error: 'Your zip arrived, but saving the run failed. Please press the button again.' };
    }
}
