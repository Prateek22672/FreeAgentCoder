'use server';

import { revalidatePath } from 'next/cache';
import { isSignedIn } from '@/lib/admin';
import { addTester, chooseEvaluationDay, finishBuildUpload, isId, recordEvaluation, removeBuild, removeZip, renewTesterCode, setTesterActive, startBuildUpload } from '@/lib/testing';
import { parseEvaluations } from '@/lib/testRules';

const PATH = '/admin/testing';

export interface CodeState {
    error?: string;
    /** Shown once, right here. It is not stored anywhere it can be read back. */
    issued?: { name: string; code: string };
}

const STORAGE_TROUBLE = 'Storage did not answer. Please try again in a minute.';

/** Checks everything about a build before a byte moves, then gives the browser a link for this one file. */
export async function startBuildAction(input: { version: unknown; channel: unknown; note: unknown; fileName: unknown; bytes: unknown }): Promise<{ id: string; uploadUrl: string } | { error: string }> {
    if (!(await isSignedIn())) return { error: 'Sign in first.' };
    try {
        return await startBuildUpload(input);
    } catch (error) {
        console.error('[testing] start build:', error instanceof Error ? error.message : error);
        return { error: STORAGE_TROUBLE };
    }
}

export async function finishBuildAction(id: unknown): Promise<{ id: string } | { error: string }> {
    if (!(await isSignedIn())) return { error: 'Sign in first.' };
    try {
        const result = await finishBuildUpload(id);
        if ('id' in result) {
            revalidatePath(PATH);
            revalidatePath('/testers', 'layout');
        }
        return result;
    } catch (error) {
        console.error('[testing] finish build:', error instanceof Error ? error.message : error);
        return { error: 'The file arrived, but saving it failed. Please press the button again.' };
    }
}

export async function removeBuildAction(form: FormData): Promise<void> {
    if (!(await isSignedIn())) return;
    const id = form.get('id');
    if (!isId(id)) return;
    await removeBuild(id).catch((error) => console.error('[testing] remove build:', error instanceof Error ? error.message : error));
    revalidatePath(PATH);
    revalidatePath('/testers', 'layout');
}

export async function addTesterAction(_state: CodeState | undefined, form: FormData): Promise<CodeState> {
    if (!(await isSignedIn())) return { error: 'Sign in first.' };
    const result = await addTester(String(form.get('name') ?? ''));
    if ('error' in result) return { error: result.error };
    revalidatePath(PATH);
    return { issued: { name: result.tester.name, code: result.code } };
}

export async function renewCodeAction(_state: CodeState | undefined, form: FormData): Promise<CodeState> {
    if (!(await isSignedIn())) return { error: 'Sign in first.' };
    const id = form.get('id');
    if (!isId(id)) return { error: 'That tester is not known.' };
    const issued = await renewTesterCode(id);
    if (!issued) return { error: 'That tester is not known.' };
    revalidatePath(PATH);
    return { issued };
}

export async function setTesterActiveAction(form: FormData): Promise<void> {
    if (!(await isSignedIn())) return;
    const id = form.get('id');
    if (!isId(id)) return;
    await setTesterActive(id, form.get('active') === 'on');
    revalidatePath(PATH);
}

export async function evaluateAction(form: FormData): Promise<void> {
    if (!(await isSignedIn())) return;
    await recordEvaluation(String(form.get('id') ?? ''), form.get('result'), form.get('note'));
    revalidatePath(PATH);
}

export async function removeZipAction(form: FormData): Promise<void> {
    if (!(await isSignedIn())) return;
    await removeZip(String(form.get('id') ?? ''));
    revalidatePath(PATH);
}

export async function chooseDayAction(form: FormData): Promise<void> {
    if (!(await isSignedIn())) return;
    await chooseEvaluationDay(form.get('day'));
    revalidatePath(PATH);
}

export interface PasteState {
    error?: string;
    recorded?: number;
    skipped?: number;
}

/** A whole evaluated batch at once: the JSON that came back from the hand-over. */
export async function pasteEvaluationsAction(_state: PasteState | undefined, form: FormData): Promise<PasteState> {
    if (!(await isSignedIn())) return { error: 'Sign in first.' };
    const parsed = parseEvaluations(String(form.get('json') ?? ''));
    if ('error' in parsed) return { error: parsed.error };
    let recorded = 0;
    let skipped = parsed.skipped;
    for (const item of parsed.items) {
        const result = await recordEvaluation(item.id, item.result, item.note);
        if ('ok' in result) recorded++;
        else skipped++;
    }
    revalidatePath(PATH);
    return { recorded, skipped };
}
