import { asksRestyle } from '@agentic/core';
import { asAskedNow } from './ruledOut';
/**
 * How hard a task is, beyond quick or deep: a hard task starts on the strongest models with deeper thinking from
 * its first step, instead of reaching them only after an error repeats. Hard is what our own outcomes show going
 * wrong most: sign-in, payments, real-time features and data migrations, or several demanding parts at once (a
 * database, security, performance, architecture, deployment, a whole app), a long specification or feature list,
 * and a second correction in a row. A quick task is never made heavier, and the reason is always said.
 */

export type Grade = 'quick' | 'standard' | 'hard';

/** Parts that are hard on their own: easy to get subtly wrong, and costly when they are. */
const RISKY: [RegExp, string][] = [
    [/\b(?:sign[\s-]?(?:in|up)|log[\s-]?in|login|auth(?:entication|orization)?|oauth|jwt|sessions?|passwords?|user accounts?|roles? and permissions?)\b/i, 'sign-in'],
    // Real money: a gateway, cards, subscriptions. A shop demo's bill, invoice or checkout is not (15 Nov).
    [/\b(?:payments?|stripe|razorpay|paypal|payment\s+gateways?|subscriptions?|card\s+payments?|upi)\b/i, 'payments'],
    [/\b(?:real[\s-]?time|websockets?|socket\.io|live (?:updates|chat|data)|multiplayer|collaborative editing)\b/i, 'real-time updates'],
    [/\b(?:migrat(?:e|ion|ions|ing)|schema change|upgrade (?:from|to) (?:react|next|node|python|angular|vue)\s*\d*)\b/i, 'a migration'],
];

/** Parts that make a task hard together: two of them, or one in a build. */
const DEMANDING: [RegExp, string][] = [
    [/\b(?:full[\s-]?stack|mern|mean|backend and (?:a )?frontend|front[\s-]?end and (?:a )?back[\s-]?end|server and (?:a )?client)\b/i, 'a full-stack app'],
    [/\b(?:databases?|postgres(?:ql)?|mysql|mongo(?:db)?|sqlite|prisma|supabase|firebase|redis|orm)\b/i, 'a database'],
    [/\b(?:secur(?:e|ity)|encrypt\w*|vulnerab\w*|xss|csrf|sql injection|rate[\s-]?limit\w*)\b/i, 'security'],
    [/\b(?:performance|optimi[sz]\w+|memory leaks?|slow(?:ness)?|concurren\w+|race conditions?|caching|scal(?:e|able|ability))\b/i, 'performance'],
    [/\b(?:architecture|microservices?|monorepo|refactor (?:the|all|every|whole|entire)\b|rewrite|port (?:it|this|the \w+) to|convert (?:it|this|the \w+) (?:to|into))\b/i, 'architecture'],
    [/\b(?:docker\w*|kubernetes|k8s|ci\/cd|pipelines?|deploy(?:ment)? to (?:aws|gcp|azure)|terraform)\b/i, 'deployment'],
    [/\b(?:from scratch|end[\s-]to[\s-]end|production[\s-]ready|complete (?:app|application|system|platform)|whole (?:app|project|codebase)|entire (?:app|project|codebase)|saas|dashboard with)\b/i, 'a whole app'],
];

/** A short look-and-feel edit: "make the login button blue" names sign-in but is not sign-in work. */
const COSMETIC = /\b(?:colou?rs?|fonts?|text|label|wording|typo|spacing|padding|margins?|align\w*|icons?|styles?|css|size|bigger|smaller|position|rename|red|blue|green|black|white|gr[ae]y|orange|purple|pink|yellow|dark|light)\b/i;
/** Something new is being made: "add dark mode and Google sign-in" is sign-in work, look words or not. */
/** A restyle of the whole site, not one button: "improve the UI of my website". */
const WHOLE_SITE = /\b(?:whole|entire|complete(?:ly)?|full|all|every|overall|website|site|ui|ux|design|pages)\b/i;
const ADDING = /\b(?:add|adding|build|implement|create|integrate|set ?up|enable|support|connect)\b/i;
const ASKED_HARD = /\b(?:think (?:hard|carefully|deeply)|carefully|complex|complicated|tricky|hard (?:problem|bug|task))\b/i;
const SPEC_FILE = /\.(?:pdf|docx?|md|txt|odt|rtf)$/i;
const BUILDING = new Set(['build', 'design', 'change', 'refactor', 'data', 'setup', 'fix', 'documents', 'other']);

export interface GradeInput {
    /** The tier already chosen: only deep work can be graded hard. */
    tier: 'fast' | 'deep';
    /** The understood kind of work, when there is one. */
    kind?: string;
    /** The request as typed, and as understood. */
    prompt: string;
    request?: string;
    /** Names of the files attached to the request. */
    attachments?: string[];
    /** This request corrects earlier work, and how many corrections came just before it. */
    correction?: boolean;
    correctionsBefore?: number;
    /** A follow-up ("continue", "yes") keeps the grade the task had. */
    followUp?: boolean;
    previous?: Grade;
    /** The project's own checks run in a test: standard work, however big the project. */
    test?: boolean;
}

/** The grade and, in plain words, why: shown with the task and kept with its outcome. */
export function gradeTask(input: GradeInput): { grade: Grade; reason: string } {
    if (input.tier === 'fast') {return { grade: 'quick', reason: 'Quick: answered on a fast model' };}
    if (input.followUp && input.previous) {return { grade: input.previous, reason: 'Continuing the same task' };}
    if (input.test) {return { grade: 'standard', reason: 'Standard: your project’s own checks' };}
    // What the request rules out ("no authentication") is not graded as asked for.
    const text = asAskedNow(`${input.prompt}\n${input.request ?? ''}`);
    const hard = (why: string) => ({ grade: 'hard' as const, reason: `Hard: ${why}. The strongest models, with deeper thinking, from the first step` });
    const words = input.prompt.split(/\s+/).filter(Boolean).length;
    if (COSMETIC.test(input.prompt) && !ADDING.test(input.prompt) && words <= 20 && !input.correction) {return { grade: 'standard', reason: '' };}

    // A new look for a whole finished site, kept working: weaker models rewrote its pages and lost how they worked (20 Dec).
    if (asksRestyle(input.prompt) && WHOLE_SITE.test(input.prompt)) {return hard('a new look for a finished site, without breaking it');}
    const risky = RISKY.filter(([re]) => re.test(text)).map(([, name]) => name);
    if (risky.length) {return hard(risky.slice(0, 2).join(' and '));}
    const demanding = DEMANDING.filter(([re]) => re.test(text)).map(([, name]) => name);
    if (demanding.length >= 2) {return hard(demanding.slice(0, 2).join(' and '));}
    if (demanding.length === 1 && (input.kind === 'build' || input.kind === 'refactor')) {return hard(demanding[0]!);}

    const listed = input.prompt.split('\n').filter((line) => /^\s*(?:[-*•]|\d+[.)])\s+\S/.test(line)).length;
    if (listed >= 4) {return hard(`${listed} things asked for at once`);}
    if (words > 120) {return hard('a long, detailed request');}
    if (input.attachments?.some((name) => SPEC_FILE.test(name)) && (!input.kind || BUILDING.has(input.kind))) {return hard('built from the document you attached');}
    if (input.correction && (input.correctionsBefore ?? 0) >= 1) {return hard('a second correction in a row');}
    if (input.correction && input.previous === 'hard') {return hard('correcting a hard task');}
    if (ASKED_HARD.test(input.prompt)) {return hard('you asked for careful work');}
    return { grade: 'standard', reason: '' };
}
