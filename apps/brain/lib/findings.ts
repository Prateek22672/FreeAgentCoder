/**
 * Findings and methods: what a real task or a test showed about FreeAgentCoder's pipeline, the evidence, and what was
 * done about it. Shown on the System page beside the map, newest first, so every finding and the method that answers
 * it stay in one place with the stage of the pipeline it belongs to (request, decide, models, do and check, result).
 * Add an entry when a finding is acted on; keep the numbers measured, never estimated without saying so.
 */

export type FindingStage = 'Request' | 'Decide' | 'Models' | 'Do and check' | 'Result and learning' | 'Trial and hosting' | 'Fyx';
export type FindingStatus = 'live' | 'in 0.6.9' | 'planned';

export interface Finding {
    date: string;
    stage: FindingStage;
    title: string;
    /** What was seen, with its numbers. */
    evidence: string;
    /** What is done about it now: the method, the kit or the rule. */
    method: string;
    status: FindingStatus;
}

export const FINDINGS: Finding[] = [
    {
        date: '2026-11-14',
        stage: 'Models',
        title: 'A busy Gemini kept a whole build on a model that makes one call a step',
        evidence:
            'Release check fullstack-extend on the 0.6.9 build: every functional check passed, but 3.06M tokens, 138 steps and 3 pauses, against 445K, 25 steps and no pause on 7 Nov. Gemini was busy at the provider in the first minute; the task moved to NVIDIA Nemotron and, by the 0.6.7 rule that a task never flips back, stayed there: 189 tool calls at about 1.4 a step (Gemini batches about 2.4) and about 20K tokens a step.',
        method:
            'A task that left its model only because that model was busy goes back to it once, when it can answer again. Never more than once a task, and never after a failure or a rate limit, so the 0.6.7 rule against going back and forth holds otherwise. Measured again the same evening: 2.76M tokens, 121 steps, 5 pauses, every functional check passed; the return fired once and Gemini was busy again within 51 s, so the run still lived on Nemotron. Not settled: the next measurements run when Gemini answers, on other kinds of app (shop desk, chatbot), and the fixed context sent with every step (about 19K tokens) is the next thing to cut, whatever the model.',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-14',
        stage: 'Fyx',
        title: 'After two weeks, the owner used Fyx only for important mail',
        evidence:
            'Owner\'s own review after 1-2 weeks of daily use: the novelty wore off, the desktop widget was opened only to check important mail. Taught by sender only, one college office\'s placement drive and its fest night were the same answer, so marking one got the other wrong.',
        method:
            'Mail is the core, so it got the work (Fyx 0.8.22): answers kept by sender AND topic (subject words as salted marks), a sender-only answer only leans; close calls (score 22-39) are asked once in "Not sure about these" instead of guessed; receipts are not bills and "10 interview questions" is not an interview; important mail slides out beside the floating button while working in another app; an opened mail becomes a reminder (before its event, the evening before an exam) or a Google Calendar event in one press.',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-14',
        stage: 'Fyx',
        title: 'Open in Gmail led to Gmail\'s 404 page',
        evidence: 'The link put the account in the path (/mail/u/name@school.in/), which Gmail answers with "Temporary Error (404)" for a Workspace account.',
        method: 'The account goes in ?authuser=, the form Google supports, and the mail is found by its Gmail id (#all/<hex>), else by its Message-ID.',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-14',
        stage: 'Do and check',
        title: 'A 463-line page read whole 28 times',
        evidence:
            'Owner\'s chatbot task on fullstack-extend: 3.09M tokens over 151 steps in four parts (about 20K a step). 70 of the 151 steps were file reads; client/src/pages/Chat.tsx alone was read 28 times and edited 16 times, nearly always to see the one line a build error named.',
        method:
            'A long file (over 200 lines) read whole right after a failed check that names its lines opens at those lines (±25) with the file\'s outline, and says how to read the rest. About 1K tokens a read instead of about 6K.',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-14',
        stage: 'Do and check',
        title: 'Seven failed steps at the start, from the project\'s own name in paths',
        evidence: 'The same task began with 7 failed read_file and list_dir calls on "fullstack-extend/client/..." while working inside fullstack-extend.',
        method: 'A path that starts with the project folder\'s own name is read inside the project when that is the only place it exists.',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-14',
        stage: 'Models',
        title: 'Four models of one overloaded provider waited on in turn',
        evidence: 'Gemini 3.8, 3.6, 3.7 and 3.5 Flash each gave no reply (39 s, then 25 s × 3) before NVIDIA answered: almost two minutes lost at the start.',
        method: 'When a second model of the same provider is busy soon after the first, the provider is overloaded: its other models rest for 5 minutes and the next provider answers.',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-14',
        stage: 'Do and check',
        title: 'The plan reminder cost a step five times',
        evidence: 'The "plan has not changed: mark the steps done" reminder fired 5 times while "Test and verify" was the only open step; each answer was a todo_write step at about 20K tokens.',
        method: 'Asked at most once a turn, and never for the last open step (the end of the task settles it).',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-14',
        stage: 'Do and check',
        title: 'Browser check scripts written from Playwright habit',
        evidence: '8 of 14 check_page calls failed: guessed button names, and page.keyboard.press "is not a function" twice.',
        method: 'page.keyboard.press and page.keyboard.type work. Guessed names keep failing over to the list of what the page shows; after four failed scripts the check asks for the API proof instead.',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-14',
        stage: 'Result and learning',
        title: 'A Wrap up summary sent back for a check that had run',
        evidence: 'The summary check said check_api "did not run" in the Wrap up part, though it ran in the part before it.',
        method: 'Continue and Wrap up carry on the same task: the checks of its earlier parts count for its summary.',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-14',
        stage: 'Do and check',
        title: 'Feature work the recipe does not cover is the costliest work',
        evidence: '9 Nov audit: adding a monthly budget by hand cost 1.3–3.0M tokens and 50–150 steps; where the recipe fitted, 312K and 15 steps. The chatbot (a chat with nested messages) had no recipe either.',
        method: 'add_resource existing: true adds fields to a kind of record it made, data kept, from the same tested recipe; a hand-changed file gets the exact lines. Next: a chat recipe (conversations with messages, streaming) from the chat starter.',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-14',
        stage: 'Do and check',
        title: 'Edits that miss, and rate limits that switch models',
        evidence: 'Audit: 2–11 "old_string not found" a run, 12 saves refused in run 5; 32–53 model switches a run on own keys.',
        method: 'From the Cline, Roo and Kilo study: several edit blocks in a call, spacing and block-anchor matching (one place or nothing), start_line as a hint; a per-minute limit waited out once on the same model, a daily one parked, Google\'s RetryInfo read.',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-14',
        stage: 'Do and check',
        title: 'Follow-up requests resent the whole last task',
        evidence: 'Audit: 26.4–29.0K tokens a step on later turns against 12.9–14.8K on a fresh build.',
        method: 'On a follow-up, the earlier turn\'s tool output keeps its newest 40K characters; the rest is a line each, the same on every step (cacheable).',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-09',
        stage: 'Result and learning',
        title: 'Made-up tool output and summaries',
        evidence: 'Run 9: four blocks of tool output the model wrote itself, then "Done! The browser check passed"; summaries naming files that do not exist.',
        method: 'Text in tools\' words that no tool returned is sent back once and dropped from the history; a summary naming a missing file or a ✓ check that never ran goes back; the end card shows a proof row built only from tool results.',
        status: 'in 0.6.9',
    },
    {
        date: '2026-11-10',
        stage: 'Trial and hosting',
        title: 'Three failures held Cloudflare back for everyone',
        evidence: '3 CPU-limit errors made one extension set Cloudflare aside; its next 67 requests counted as fallbacks too, so 70 of 198 passed the 1 in 4.',
        method: 'Only real failures count toward the hold: requests sent while an extension had set Cloudflare aside are left out.',
        status: 'planned',
    },
];
