'use strict';

/**
 * Category 1 on the bar: "fill this form", "remember what I filled", "remember my PAN is …", "what do you know about
 * me", "forget my phone number", "use this as my resume".
 *
 * The form is the window the person was in when they opened Fyx (ctx.target, a window handle); Fyx reads it through
 * Windows UI Automation (uia.js), so it works in their own Chrome, Edge and desktop apps without an extension.
 * ctx.hand (uia.js createHand) and ctx.vault (vault.js) come from main.js; ctx.formMemory keeps what Fyx last filled in
 * which window, so a later "remember what I filled" can tell the person's own corrections from Fyx's values.
 */

const path = require('path');
const { planFill, planLine } = require('./fill');
const { formBoxes } = require('./watch');
const { fillWithHand } = require('./uia');
const { learnFromForm, keepLabels, keepAccepted, learnLine, factsFromWords } = require('./learn');
const { norm, kindsIn, KINDS } = require('./fields');
const { keepable, createVault } = require('./vault');
const { findResumes, clearPick, resumeCard, hintWords } = require('./resume');

const pretty = (kind) => String(kind).replace(/^permanent:/, 'permanent ').replace(/_/g, ' ');
const hide = (kind, value) => (KINDS[String(kind).replace(/^permanent:/, '')] || {}).private ? `${String(value).slice(0, 2)}••••${String(value).slice(-2)}` : String(value);
const shown = (f) => (f.file ? path.basename(f.file) : f.option ? f.option.text : f.checked !== undefined ? (f.checked ? 'ticked' : 'not ticked') : String(f.value));

async function readTarget(ctx) {
    if (!ctx.target || !ctx.target.hwnd) {
        throw new Error('Open the form first, then call Fyx from it.');
    }
    if (!ctx.hand) {
        throw new Error('Filling forms needs Windows.');
    }
    const read = await ctx.hand.read(ctx.target.hwnd);
    // 12 Dec 2026, the owner: "fill this form" on a ChatGPT page ended in "Nothing here Fyx knows yet", as if the chat box were a form.
    if (read.chat) {
        throw new Error('That window is a chat (ChatGPT, Claude or similar), not a form. Open the form page, then ask again.');
    }
    if (!read.fields.length) {
        throw new Error('I could not see any boxes in that window. If it is a browser, scroll the form into view and ask again.');
    }
    return read;
}

/** The vault as it would be with a resume's details in it: for showing a plan before anything is kept. */
function withResume(ctx, resume) {
    const kept = JSON.stringify(ctx.vault.snapshot());
    const vault = createVault({ load: () => kept, save: () => {} });
    const own = new Set(ctx.vault.facts().filter((f) => f.source !== 'resume').map((f) => f.kind));
    const facts = Object.entries(resume.facts).filter(([k, v]) => !own.has(k) && vault.set(k, v, 'resume'));
    vault.docs('resume_file').forEach((d) => vault.removeDoc(d.id));
    vault.addDoc({ kind: 'resume_file', path: resume.file });
    return { vault, learn: { file: resume.file, facts } };
}

/** Keeps a chosen resume: its details (never over what the person said themselves) and the file for upload boxes. */
function keepResume(ctx, learn) {
    for (const [kind, value] of learn.facts) {
        ctx.vault.set(kind, value, 'resume');
    }
    ctx.vault.docs('resume_file').forEach((d) => ctx.vault.removeDoc(d.id));
    ctx.vault.addDoc({ kind: 'resume_file', path: learn.file });
}

function fillPlan(read, ctx, params, vault, learn) {
    const plan = planFill(read.fields, { vault, host: '', context: ctx.target.title || '', allowPrivate: !!params.allowPrivate });
    let line = planLine(plan);
    // Only a search box, a message box or a code box (nothing a form asks for): say so, not "Fyx does not know this yet".
    if (!plan.fills.length && !formBoxes(read.fields).length) {
        line = 'I can’t see a form in that window, only a search or message box. Open the form page, then ask again.';
        return { summary: line, details: [], needsOk: false, output: { kind: 'text', text: line }, fill: plan, learn, read: { fields: read.fields, members: [...read.members.entries()] } };
    }
    if (learn && plan.fills.length) {
        line = `From ${path.basename(learn.file)}: ${line}`;
    } else if (!plan.fills.length && !ctx.vault.has('full_name') && !learn) {
        line = 'I don’t have your details yet. Put your resume on this computer, or tell me “my phone is …”, then ask again.';
    }
    const details = plan.fills.slice(0, 8).map((f) => `${(f.label || pretty(f.kind)).slice(0, 32)} → ${hide(f.kind, shown(f)).slice(0, 40)}`);
    if (plan.privateAsk.length) {
        details.push(`Not filled unless you say "fill everything": ${plan.privateAsk.map((p) => pretty(p.kind)).join(', ')}`);
    }
    if (plan.untouched.some((u) => /never fills/.test(u.reason))) {
        details.push('Passwords, codes and card details stay yours to type.');
    }
    return {
        summary: line,
        details,
        needsOk: plan.fills.length > 0,
        output: { kind: 'text', text: line },
        fill: plan,
        learn,
        read: { fields: read.fields, members: [...read.members.entries()] },
    };
}

/** The dropdown and radio questions Fyx could not answer: asked one at a time as options to tap, never typed. */
function questionsOf(plan) {
    const byId = new Map(plan.read.fields.map((f) => [f.id, f]));
    return plan.fill.ask.map((a) => {
        const options = ((byId.get(a.id) || {}).options || []).filter((o) => o.text && !/^[-\s]*(select|choose|please|pick|--)/i.test(o.text));
        return { id: a.id, kind: a.kind, label: String(a.label || '').replace(/\s*\*\s*$/, '').trim(), options };
    }).filter((q) => q.label && q.options.length >= 2 && q.options.length <= 8);
}

/** The next question, or the offer to keep what the person types themselves. */
function nextStep(read, questions, said) {
    const save = { title: 'Save what I typed', sub: 'Type the other boxes in the form first, then tap: Fyx keeps them for next time', plan: { save: true } };
    const q = questions[0];
    if (!q) {
        return { summary: said, choices: [save] };
    }
    const choices = q.options.map((o) => ({
        title: o.text,
        plan: { read, answered: q, questions: questions.slice(1), fill: { fills: [{ id: q.id, kind: q.kind, label: q.label, option: o, value: o.value }], ask: [], untouched: [], privateAsk: [] } },
    }));
    return { summary: `${said} ${q.label}? Tap one and I will remember it.`.trim(), choices: [...choices, save] };
}

/** Puts the chosen file into the page's upload box; if that cannot be done, the path is left on the clipboard. */
async function attachNow(ctx, file) {
    if (!ctx.target || !ctx.target.hwnd || !ctx.hand || !ctx.hand.attach) {
        throw new Error('Open the form first, then call Fyx from it.');
    }
    const name = path.basename(file);
    let out;
    try {
        out = await ctx.hand.attach(ctx.target.hwnd, file);
    } catch (e) {
        if (ctx.log) {
            ctx.log(`attach: ${e && e.message}`);
        }
        out = { done: false, step: 'helper' };
    }
    if (ctx.log) {
        ctx.log(`attach: ${out.done ? (out.shown ? 'done, the page shows it' : 'chosen, not yet seen on the page') : `stopped at ${out.step}`}`);
    }
    if (out.done) {
        return { ok: true, summary: out.shown ? `Attached ${name}. Check it, then press Submit yourself.` : `I chose ${name} in the file box. Check it shows on the form before you submit.`, done: 1 };
    }
    if (ctx.clipboard) {
        ctx.clipboard.writeText(file);
    }
    const why = { file: 'that file is not there any more', button: 'I could not find the upload button on screen (scroll it into view and ask again)', dialog: 'the file box did not open', choose: 'the file box would not take the name', open: 'the file box did not close; press Open in it', already: 'a file box is already open (close it and ask again)', helper: 'it did not finish (close any file box left open and ask again)' }[out.step] || 'it did not work';
    return { ok: false, summary: `Not attached: ${why}. The file’s path is copied, so you can paste it into the file box yourself.` };
}

/** The resume picked before, if the file is still there. */
const keptResume = (ctx) => ((ctx.vault.docs('resume_file') || []).slice(-1)[0] || {}).path;

async function saveTyped(ctx) {
    const read = await readTarget(ctx);
    const before = ctx.formMemory && ctx.formMemory.get(ctx.target.hwnd);
    const found = learnFromForm(read.fields, { vault: ctx.vault, host: '', fyxFilled: before ? before.filled : new Map() });
    keepLabels(ctx.vault, found.labels);
    const kept = keepAccepted(ctx.vault, found);
    return { ok: true, summary: kept ? `Saved ${kept} detail${kept === 1 ? '' : 's'} on this computer for next time.` : 'Nothing new to save yet.', done: kept };
}

const fillForm = {
    id: 'fill-form',
    category: 1,
    title: 'Fill a form with your details',
    examples: ['fill this form', 'fill the form for me', 'autofill this', 'fill my details here', 'fill in this application'],
    match(text) {
        const t = norm(text);
        if (/\b(fill|autofill|auto fill|complete)\b.*\b(form|application|details|this|it|page|fields?|boxes|resume|cv)\b|^(fill|autofill)( it| this)?$/.test(t) && !/\bexcel|sheet|spreadsheet|table|column|cell/.test(t)) {
            const hint = /\b(resume|cv)\b/.test(t) ? hintWords(t) : [];
            return { score: 0.94, params: { hint, allowPrivate: /\b(aadha?a?r|pan|passport)\b|\ball\b.*\bdetails\b/.test(t) } };
        }
        return null;
    },
    async plan(params, ctx) {
        const read = await readTarget(ctx);
        const hint = params.hint || [];
        // Without the basics (or when a resume is named) the details come from their resume: shown, and kept only on a yes.
        if (hint.length || !['full_name', 'email', 'phone'].every((k) => ctx.vault.has(k))) {
            const list = await findResumes(ctx, hint).catch(() => []);
            const one = clearPick(list, hint);
            if (one) {
                const w = withResume(ctx, one);
                return fillPlan(read, ctx, params, w.vault, w.learn);
            }
            if (list.length) {
                return {
                    summary: 'Which resume should I fill this from?',
                    needsOk: false,
                    choices: list.slice(0, 4).map((r) => {
                        const w = withResume(ctx, r);
                        return { ...resumeCard(r), plan: fillPlan(read, ctx, params, w.vault, w.learn) };
                    }),
                };
            }
        }
        return fillPlan(read, ctx, params, ctx.vault);
    },
    async run(plan, ctx) {
        if (plan.attach) {
            return attachNow(ctx, plan.attach);
        }
        if (plan.save) {
            return saveTyped(ctx);
        }
        const read = { fields: plan.read.fields, members: new Map(plan.read.members) };
        if (plan.learn) {
            keepResume(ctx, plan.learn);
        }
        if (plan.answered) {
            // One tapped answer: put it in its box, keep it, and ask the next.
            const read = { fields: plan.read.fields, members: new Map(plan.read.members) };
            const { results } = await fillWithHand(ctx.hand, plan.fill, read);
            const value = plan.fill.fills[0].option.text;
            const kept = (plan.answered.kind && ctx.vault.set(plan.answered.kind, value, 'you')) || ctx.vault.addAnswer(plan.answered.label, value);
            const said = results.some((r) => r.ok) ? (kept ? 'Filled and remembered.' : 'Filled.') : 'That box did not take it; pick it in the form.';
            const next = nextStep(plan.read, plan.questions, said);
            return { ok: true, summary: next.summary, choices: next.choices, done: 1 };
        }
        const { results, skipped } = await fillWithHand(ctx.hand, plan.fill, read);
        const done = results.filter((r) => r.ok).length + 0;
        const failed = results.filter((r) => !r.ok);
        // An upload box: the file's path goes on the clipboard, ready to paste in the upload window.
        const upload = skipped.find((s) => s.file);
        if (upload && ctx.clipboard) {
            ctx.clipboard.writeText(upload.file);
        }
        if (ctx.formMemory) {
            ctx.formMemory.set(ctx.target.hwnd, { at: ctx.now(), filled: new Map(plan.fill.fills.map((f) => [f.id, { kind: f.kind, value: shown(f) }])) });
        }
        const yours = [...plan.fill.ask.slice(0, 3).map((a) => a.label.replace(/\s*\*$/, '')), ...skipped.filter((s) => s.type).map((s) => s.note)];
        const parts = [`Filled ${done} box${done === 1 ? '' : 'es'}.`];
        if (upload) {
            parts.push(ctx.hand.attach ? 'There is an upload box: tap “Attach my resume”.' : `For "${path.basename(upload.file)}", press its upload button and paste: the path is copied.`);
        }
        if (failed.length) {
            parts.push(`${failed.length} did not take: ${failed.slice(0, 2).map((f) => f.note).filter(Boolean).join('; ')}.`);
        }
        if (yours.length) {
            parts.push(`Yours: ${yours.join(', ')}.`);
        }
        parts.push('Nothing is sent until you press Submit yourself.');
        const next = nextStep(plan.read, questionsOf(plan), parts.join(' '));
        // An upload box on the page and a resume known: one tap attaches it.
        const resume = (upload && upload.file) || keptResume(ctx);
        const box = resume && ctx.hand.attach ? await ctx.hand.uploadBox(ctx.target.hwnd).catch(() => false) : false;
        const choices = box ? [...(next.choices || []), { title: 'Attach my resume', sub: path.basename(resume), file: resume, plan: { attach: resume } }] : next.choices;
        return { ok: done > 0, summary: next.summary, choices, done, failed: failed.map((f) => ({ error: f.note || 'did not take' })) };
    },
};

const learnForm = {
    id: 'learn-form',
    category: 1,
    title: 'Remember what you filled in a form',
    examples: ['remember what I filled', 'learn this form', 'save my details from this form', 'remember these details'],
    match(text) {
        const t = norm(text);
        if (/\b(remember|learn|save|keep|note)\b.*\b(what i (filled|typed|entered)|this form|these details|from this form|the form)\b/.test(t)) {
            return { score: 0.9, params: {} };
        }
        return null;
    },
    async plan(params, ctx) {
        const read = await readTarget(ctx);
        const before = ctx.formMemory && ctx.formMemory.get(ctx.target.hwnd);
        const found = learnFromForm(read.fields, { vault: ctx.vault, host: '', fyxFilled: before ? before.filled : new Map() });
        const line = learnLine(found);
        const details = [
            ...found.facts.map((f) => `${pretty(f.kind)}: ${hide(f.kind, f.value).slice(0, 40)}${f.change ? ` (was ${hide(f.kind, f.before).slice(0, 20)})` : ''}`),
            ...found.answers.map((a) => `Your answer to "${a.question.slice(0, 40)}"`),
        ].slice(0, 8);
        if (found.labels.length) {
            details.push(`Also learned what ${found.labels.length === 1 ? 'one question means' : `${found.labels.length} questions mean`} here.`);
        }
        return { summary: line || (found.labels.length ? 'Learned what this form’s questions mean. Nothing new to keep.' : 'Nothing new here that I do not already know.'), details, needsOk: !!line, found };
    },
    async run(plan, ctx) {
        const labels = keepLabels(ctx.vault, plan.found.labels);
        const kept = keepAccepted(ctx.vault, plan.found);
        return { ok: true, summary: `Kept ${kept} detail${kept === 1 ? '' : 's'}${labels ? ` and ${labels} question${labels === 1 ? '' : 's'}` : ''}. Next form, they fill themselves.`, done: kept + labels };
    },
};

const rememberDetail = {
    id: 'remember-detail',
    category: 1,
    title: 'Remember a detail you tell Fyx',
    examples: ['remember my PAN is ABCDE1234F', 'my blood group is B+', 'note that my college is JNTU Hyderabad', 'i was born on 12 May 2002'],
    match(text) {
        const facts = factsFromWords(text);
        const t = norm(text);
        // Said as a statement about themselves, not a question ("what is my PAN?").
        if (facts.length && !/\?\s*$/.test(String(text)) && !/^(what|which|when|where|who|how|do you|did i|is my|are my)\b/.test(t)) {
            return { score: /\b(remember|note|save|keep)\b/.test(t) ? 0.93 : 0.75, params: { facts } };
        }
        return null;
    },
    async plan(params, ctx) {
        const facts = params.facts.filter((f) => keepable(f.kind));
        const lines = facts.map((f) => {
            const had = ctx.vault.get(f.kind);
            return `${pretty(f.kind)}: ${hide(f.kind, f.value)}${had !== undefined && String(had) !== String(f.value) ? ` (was ${hide(f.kind, had)})` : ''}`;
        });
        return { summary: facts.length === 1 ? `Keep your ${lines[0].replace(/: /, ' as ')}?` : `Keep ${facts.length} details?`, details: facts.length > 1 ? lines : [], needsOk: true, facts };
    },
    async run(plan, ctx) {
        const kept = plan.facts.filter((f) => ctx.vault.set(f.kind, f.value, 'you said')).length;
        return { ok: kept > 0, summary: kept ? 'Kept. Forms will use it from now on, and only on this computer.' : 'I could not keep that.', done: kept };
    },
};

const whatYouKnow = {
    id: 'what-you-know',
    category: 1,
    title: 'See or forget what Fyx knows about you',
    examples: ['what do you know about me', 'show my saved details', 'forget my phone number', 'forget everything about me'],
    match(text) {
        const t = norm(text);
        if (/\bwhat (do )?you know about me\b|\b(show|list|see)\b.*\b(my )?(saved |stored )?(details|info|information|data)\b/.test(t)) {
            return { score: 0.9, params: { show: true } };
        }
        const forget = /\b(forget|remove|delete|erase)\b\s+(?:my\s+)?(.+)$/.exec(t);
        if (forget) {
            if (/^(everything|all|all my details|it all)( about me)?$/.test(forget[2])) {
                return { score: 0.9, params: { forgetAll: true } };
            }
            const kinds = kindsIn(forget[2]).filter(keepable);
            if (kinds.length) {
                return { score: 0.88, params: { forget: kinds.find((k) => k !== 'full_name') || kinds[0] } };
            }
        }
        return null;
    },
    async plan(params, ctx) {
        if (params.show) {
            const facts = ctx.vault.facts();
            const docs = ctx.vault.docs();
            const answers = ctx.vault.answers ? ctx.vault.answers() : [];
            return {
                summary: facts.length ? `I know ${facts.length} detail${facts.length === 1 ? '' : 's'}, ${docs.length} document${docs.length === 1 ? '' : 's'} and ${answers.length} of your answers. All on this computer, encrypted.` : 'I know nothing about you yet. Fill a form once, or tell me ("remember my college is …").',
                details: facts.slice(0, 8).map((f) => `${pretty(f.kind)}: ${hide(f.kind, f.value)}`),
                needsOk: false,
                output: { kind: 'table', columns: ['What', 'Value', 'From'], rows: [...facts.map((f) => [pretty(f.kind), hide(f.kind, f.value), f.source]), ...docs.map((d) => [pretty(d.kind), d.name, 'your file'])] },
            };
        }
        if (params.forgetAll) {
            return { summary: 'Forget everything I know about you: details, documents and answers?', details: [], needsOk: true, forgetAll: true };
        }
        const had = ctx.vault.get(params.forget);
        if (had === undefined) {
            return { summary: `I do not have your ${pretty(params.forget)}.`, needsOk: false };
        }
        return { summary: `Forget your ${pretty(params.forget)} (${hide(params.forget, had)})?`, needsOk: true, forget: params.forget };
    },
    async run(plan, ctx) {
        if (plan.forgetAll) {
            ctx.vault.clear();
            return { ok: true, summary: 'Done. I know nothing about you now.', done: 1 };
        }
        ctx.vault.forget(plan.forget);
        return { ok: true, summary: `Forgot your ${pretty(plan.forget)}.`, done: 1 };
    },
};

const DOC_WORDS = [
    ['resume_file', /\b(resume|cv|curriculum vitae|bio ?data)\b/],
    ['photo_file', /\b(photo|picture|passport size)\b/],
    ['signature_file', /\bsignature\b/],
    ['cover_letter_file', /\bcover letter\b/],
    ['marksheet_file', /\bmark ?sheet|grade card|transcript\b/],
    ['id_proof_file', /\b(id proof|aadha?a?r card|pan card)\b/],
];

const addDocument = {
    id: 'add-document',
    category: 1,
    title: 'Keep a document for forms (resume, photo, signature)',
    examples: ['use this as my resume', 'my resume is in downloads', 'save my photo for forms', 'use C:\\Users\\me\\cv.pdf as my resume'],
    match(text) {
        const t = norm(text);
        const kind = (DOC_WORDS.find(([, re]) => re.test(t)) || [])[0];
        if (kind && /\b(use|save|keep|this is|my .* is (in|at)|add|remember)\b/.test(t)) {
            const quoted = /([a-z]:\\[^"<>|?*\n]+\.[a-z0-9]{2,5})/i.exec(String(text));
            const tags = (/\bfor (\w+(?: \w+)?) (jobs?|roles?|applications?)\b/.exec(t) || [])[1];
            return { score: 0.88, params: { kind, file: quoted ? quoted[1] : undefined, tags: tags ? tags.split(' ') : [] } };
        }
        return null;
    },
    async plan(params, ctx) {
        let file = params.file;
        if (!file) {
            // The newest file of that kind in Downloads, Documents or Desktop.
            const want = params.kind === 'photo_file' || params.kind === 'signature_file' ? /\.(jpe?g|png|webp)$/i : /\.(pdf|docx?)$/i;
            const named = DOC_WORDS.find(([k]) => k === params.kind)[1];
            let best;
            for (const dir of [ctx.dirs.downloads, ctx.dirs.documents, ctx.dirs.desktop].filter(Boolean)) {
                let names = [];
                try {
                    names = await ctx.fs.readdir(dir);
                } catch {
                    continue;
                }
                for (const name of names) {
                    if (!want.test(name) || !named.test(norm(name))) {
                        continue;
                    }
                    const full = path.join(dir, name);
                    try {
                        const st = await ctx.fs.stat(full);
                        if (!best || st.mtimeMs > best.at) {
                            best = { path: full, at: st.mtimeMs };
                        }
                    } catch {
                        // Gone or locked: skipped.
                    }
                }
            }
            file = best && best.path;
        }
        if (!file) {
            return { summary: `I could not find your ${pretty(params.kind).replace(/ file$/, '')}. Say where it is, like "use C:\\Users\\you\\Downloads\\cv.pdf as my resume".`, needsOk: false };
        }
        try {
            await ctx.fs.stat(file);
        } catch {
            return { summary: `I cannot open ${file}.`, needsOk: false };
        }
        return { summary: `Use ${path.basename(file)} as your ${pretty(params.kind).replace(/ file$/, '')} for forms?`, details: [file], needsOk: true, doc: { kind: params.kind, path: file, tags: params.tags } };
    },
    async run(plan, ctx) {
        const entry = ctx.vault.addDoc(plan.doc);
        return { ok: true, summary: `Kept. Forms that ask for a ${pretty(entry.kind).replace(/ file$/, '')} will get ${entry.name}.`, done: 1 };
    },
};

const useResume = {
    id: 'use-resume',
    category: 1,
    title: 'Take your details from a resume',
    examples: ['use my JTP resume', 'take my details from the resume', 'my resumes', 'jtp resume'],
    match(text) {
        const t = norm(text);
        // A question about a resume is answered from it (answer-from-files), not taken as "use it".
        if (/^(what|whats|which|when|where|who|how|did|do|does|have|has|is|tell me)\b/.test(t)) {
            return null;
        }
        if (!/\b(resumes?|cv)\b/.test(t) || /\b(fill|cover letter|build|make|write|create|improve|edit|tailor|zip|move|copy|delete|rename|upload|attach)\b/.test(t) || /\bas (my |a |the )?(resume|cv)\b|\b(resume|cv) is (in|at|on)\b/.test(t) || /[a-z]:\\/i.test(String(text))) {
            return null;
        }
        return { score: 0.93, params: { hint: hintWords(t) } };
    },
    async plan(params, ctx) {
        const hint = params.hint || [];
        const list = await findResumes(ctx, hint);
        if (!list.length) {
            return { summary: 'I could not find a resume of yours on the Desktop, in Documents or in Downloads.', needsOk: false };
        }
        const card = (r) => {
            const w = withResume(ctx, r);
            const details = w.learn.facts.map(([k, v]) => `${pretty(k)}: ${hide(k, v).slice(0, 44)}`);
            return { summary: `Use ${r.name} for your forms?`, details, needsOk: true, learn: w.learn };
        };
        const one = clearPick(list, hint);
        if (one) {
            return { ...card(one), choices: undefined };
        }
        return { summary: `I found ${list.length} of your resumes. Tap the one to use for forms.`, needsOk: false, choices: list.slice(0, 5).map((r) => ({ ...resumeCard(r), plan: card(r) })) };
    },
    async run(plan, ctx) {
        keepResume(ctx, plan.learn);
        return { ok: true, summary: `Saved ${plan.learn.facts.length} details from ${path.basename(plan.learn.file)} on this computer. Forms will use them.`, done: plan.learn.facts.length };
    },
};

const uploadResume = {
    id: 'upload-resume',
    category: 1,
    title: 'Attach your resume to the form',
    examples: ['upload my resume here', 'attach my resume', 'upload my jtp resume', 'attach my cv to this form'],
    match(text) {
        const t = norm(text);
        if (!/\b(resumes?|cv)\b/.test(t) || /\b(fill|details|from|drive|e ?mail|whats ?app|linkedin|build|make|write|create|improve|edit|tailor|zip|rename|delete)\b/.test(t)) {
            return null;
        }
        if (!/\b(upload|attach)\b/.test(t) && !(/\b(add|put|choose|select|insert)\b/.test(t) && /\b(here|form|this|there)\b/.test(t))) {
            return null;
        }
        return { score: 0.96, params: { hint: hintWords(t) } };
    },
    async plan(params, ctx) {
        if (!ctx.target || !ctx.target.hwnd) {
            return { summary: 'Open the form first, then call Fyx from it.', needsOk: false };
        }
        const hint = params.hint || [];
        const ask = (file, extra) => ({ summary: `Attach ${path.basename(file)} to this form?`, details: extra ? [extra] : [], needsOk: true, attach: file });
        // With no word saying which, the one picked before is the one.
        const kept = !hint.length && keptResume(ctx);
        if (kept) {
            return ask(kept, 'The resume you picked last time.');
        }
        const list = await findResumes(ctx, hint);
        if (!list.length) {
            return { summary: 'I could not find a resume of yours on the Desktop, in Documents or in Downloads.', needsOk: false };
        }
        const one = clearPick(list, hint);
        if (one) {
            return ask(one.file, resumeCard(one).sub);
        }
        return { summary: 'Which resume should I attach?', needsOk: false, choices: list.slice(0, 5).map((r) => ({ ...resumeCard(r), plan: ask(r.file) })) };
    },
    async run(plan, ctx) {
        const out = await attachNow(ctx, plan.attach);
        if (out.ok) {
            ctx.vault.docs('resume_file').forEach((d) => ctx.vault.removeDoc(d.id));
            ctx.vault.addDoc({ kind: 'resume_file', path: plan.attach });
        }
        return out;
    },
};

module.exports = [fillForm, learnForm, rememberDetail, whatYouKnow, addDocument, useResume, uploadResume];
