import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { displayPath, toolError, type Tool } from '@agentic/core';
import { brokenLinks, pageList, pageTexts } from './docCheck';
import { editDocx, editPptx, EditError, openPackage, parsePages, savePackage, type EditStep } from './docEdit';
import { renderToPdf } from './render';

/** A step as the model writes it. */
interface StepArgs {
    action: string;
    page?: number;
    pages?: string;
    image?: string;
    from?: string;
    nth?: number;
    find?: string;
    replace?: string;
}

interface Args {
    path: string;
    save_as?: string;
    steps: StepArgs[];
}

/** Word holds a file it has open, and Windows refuses anyone else. Python calls this "Package not found". */
function lockedMessage(file: string, error: unknown): string | undefined {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    return code === 'EBUSY' || code === 'EPERM' || code === 'EACCES' ? `${path.basename(file)} is open in another app, most likely Word or PowerPoint. Ask the person in one line to close it, then call this again. Do not close their app for them.` : undefined;
}

/** The text of each page, or none when nothing here can render the file: then the breaks written in it decide. */
async function pagesOf(file: string, signal: AbortSignal): Promise<string[]> {
    const rendered = await renderToPdf(file, signal);
    return 'error' in rendered ? [] : pageTexts(new Uint8Array(await readFile(rendered.pdf))).catch(() => []);
}

/**
 * Changes a Word or PowerPoint file by page. The result is worked out on a copy, checked, and only then saved, so a step
 * that goes wrong leaves the person's file as it was.
 */
export const editDocumentTool: Tool<Args> = {
    name: 'edit_document',
    description:
        'Change an existing .docx or .pptx by page, or make a PDF of one. This does the file work itself, keeps everything else exactly as it was, checks the result and only then saves it: use it instead of writing python-docx or python-pptx code. Page numbers count from the start of the file as it is now (check_document lists them), never within what is being added; a slide in a Word document means a page. Actions: replace_page_with_image (page, image), remove_pages (pages), append_pages (from, pages), replace_image (nth, image), replace_text (find, replace), export_pdf. Pages are written "last 4", "5-8" or "2,3". Put every change in one call. Without save_as the file itself is changed.',
    parameters: {
        type: 'object',
        properties: {
            path: { type: 'string', description: 'The .docx or .pptx to change' },
            save_as: { type: 'string', description: 'Save the result here instead, when the person asked for a new file, e.g. "final report.docx"' },
            steps: {
                type: 'array',
                description: 'What to do, all in one call',
                items: {
                    type: 'object',
                    properties: {
                        action: { type: 'string', enum: ['replace_page_with_image', 'remove_pages', 'append_pages', 'replace_image', 'replace_text', 'export_pdf'] },
                        page: { type: 'number', description: 'replace_page_with_image: the page or slide that becomes only this picture' },
                        pages: { type: 'string', description: 'remove_pages and append_pages: "last 4", "5-8" or "2,3"' },
                        image: { type: 'string', description: 'The picture file, PNG or JPEG' },
                        from: { type: 'string', description: 'append_pages: the .docx to take the pages from' },
                        nth: { type: 'number', description: 'replace_image: which picture, counting from 1 in reading order' },
                        find: { type: 'string', description: 'replace_text: the exact text' },
                        replace: { type: 'string', description: 'replace_text: what to put instead' },
                    },
                    required: ['action'],
                },
            },
        },
        required: ['path', 'steps'],
    },
    kind: 'write',
    label: (a, ws) => `Change ${displayPath(ws, ws.resolve(a.path))}`,
    paths: (a, ws) => [ws.resolve(a.path), ...(a.save_as ? [ws.resolve(a.save_as)] : [])],
    async prepare(args, ctx) {
        const ws = ctx.workspace;
        const file = ws.resolve(args.path);
        const ext = path.extname(file).toLowerCase();
        if (ext !== '.docx' && ext !== '.pptx') {
            return toolError('edit_document changes .docx and .pptx files.');
        }
        const steps = Array.isArray(args.steps) ? args.steps : [];
        if (!steps.length) {
            return toolError('Say what to change in steps.');
        }
        const asPdf = /\.pdf$/i.test(args.save_as ?? '');
        const target = args.save_as && !asPdf ? ws.resolve(/\.\w+$/.test(args.save_as) ? args.save_as : `${args.save_as}${ext}`) : file;
        if (path.extname(target).toLowerCase() !== ext) {
            return toolError(`save_as must also be a ${ext} file. To make a PDF, add the step export_pdf.`);
        }
        return {
            run: async () => {
                try {
                    return await apply();
                } catch (error) {
                    const locked = lockedMessage(file, error);
                    if (locked) {
                        return toolError(locked);
                    }
                    return toolError(error instanceof EditError ? `Nothing was changed: ${error.message}` : `Nothing was changed: ${error instanceof Error ? error.message : String(error)}`);
                }
            },
        };

        async function apply() {
            const signal = ctx.signal;
            const changes = steps.filter((step) => step.action !== 'export_pdf');
            const wantsPdf = changes.length !== steps.length || asPdf;
            let source = file;
            const notes: string[] = [];
            let work: string | undefined;
            if (changes.length) {
                const parts = openPackage(new Uint8Array(await readFile(file)));
                const pages = ext === '.docx' ? await pagesOf(file, signal) : [];
                const total = pages.length;
                const built: EditStep[] = [];
                for (const step of changes) {
                    built.push(await prepareStep(step, total));
                }
                const edited = ext === '.docx' ? editDocx(parts, pages, built) : editPptx(parts, built);
                const bytes = savePackage(edited.parts);
                const broken = brokenLinks(openPackage(bytes));
                if (broken.length) {
                    return toolError(`Nothing was changed, as the result would not open cleanly:\n${broken.join('\n')}`);
                }
                const folder = path.join(ws.root, '.freeagentcoder', 'work');
                await mkdir(folder, { recursive: true });
                work = path.join(folder, `${randomUUID()}${ext}`);
                await writeFile(work, bytes);
                notes.push(...edited.notes);
                try {
                    await saveOver(work, target);
                } catch (error) {
                    await rm(work, { force: true }).catch(() => undefined);
                    const locked = lockedMessage(target, error);
                    if (locked) {
                        return toolError(`Nothing was changed: ${locked}`);
                    }
                    throw error;
                }
                source = target;
            }
            let pdfNote = '';
            if (wantsPdf) {
                const rendered = await renderToPdf(source, signal);
                if ('error' in rendered) {
                    return toolError(`${changes.length ? `${notes.join(' ')} But no PDF was made: ` : ''}${rendered.error}`);
                }
                const pdf = asPdf ? ws.resolve(args.save_as!) : source.slice(0, -ext.length) + '.pdf';
                if (path.resolve(rendered.pdf) !== path.resolve(pdf)) {
                    await copyFile(rendered.pdf, pdf);
                }
                pdfNote = `Made ${displayPath(ws, pdf)}.`;
            }
            const rendered = await renderToPdf(source, signal);
            const list = 'error' in rendered ? undefined : await pageList(new Uint8Array(await readFile(rendered.pdf))).catch(() => undefined);
            const shown = displayPath(ws, source);
            return {
                content: [changes.length ? `Saved ${shown}. Every picture and link in it resolves.` : '', ...notes, pdfNote, list ? `What is on each page now:\n${list.join('\n')}` : ''].filter(Boolean).join('\n'),
                summary: changes.length ? `${list ? `${list.length} pages` : 'saved'}${pdfNote ? ', PDF made' : ''}` : 'PDF made',
            };
        }

        async function prepareStep(step: StepArgs, total: number): Promise<EditStep> {
            const picture = async () => {
                if (!step.image) {
                    throw new EditError(`${step.action} needs image: the picture file.`);
                }
                const imagePath = ws.resolve(step.image);
                return { image: new Uint8Array(await readFile(imagePath)), imageName: path.basename(imagePath) };
            };
            switch (step.action) {
                case 'replace_page_with_image':
                    if (!step.page) {
                        throw new EditError('replace_page_with_image needs page.');
                    }
                    return { action: step.action, page: Number(step.page), ...(await picture()) };
                case 'remove_pages':
                    return { action: step.action, pages: parsePages(String(step.pages ?? ''), total || 10_000) };
                case 'append_pages': {
                    if (!step.from || !step.pages) {
                        throw new EditError('append_pages needs from and pages.');
                    }
                    const other = ws.resolve(step.from);
                    return { action: step.action, from: openPackage(new Uint8Array(await readFile(other))), fromPages: await pagesOf(other, ctx.signal), pages: String(step.pages) };
                }
                case 'replace_image':
                    return { action: step.action, nth: Number(step.nth ?? 0), ...(await picture()) };
                case 'replace_text':
                    if (!step.find) {
                        throw new EditError('replace_text needs find.');
                    }
                    return { action: step.action, find: step.find, replace: step.replace ?? '' };
                default:
                    throw new EditError(`There is no action "${step.action}".`);
            }
        }
    },
};

/** Puts the finished file in place in one move, so a failure cannot leave half of it. */
async function saveOver(work: string, target: string): Promise<void> {
    await mkdir(path.dirname(target), { recursive: true });
    try {
        await rename(work, target);
    } catch (error) {
        // Across drives a rename cannot work; a locked file must still say so.
        if ((error as NodeJS.ErrnoException).code !== 'EXDEV') {
            throw error;
        }
        await copyFile(work, target);
        await rm(work, { force: true });
    }
}
