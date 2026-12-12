'use strict';

/**
 * "Report this answer" (Microsoft Store policy 11.16 for AI apps): the person flags an AI answer as wrong, harmful,
 * offensive or something else. Only what they see is sent, and only when they press Send: the question, the answer, the
 * reason, their optional note and Fyx's version. No id, no settings, no mail, no to-dos. The site keeps it for the owner
 * to read (apps/brain/app/api/fyx/report). Sizes match what the site keeps, so nothing is cut twice.
 */

const REASONS = ['wrong', 'harmful', 'offensive', 'other'];
const LIMITS = { question: 2000, answer: 4000, note: 1000, version: 20 };
const ENDPOINT = '/api/fyx/report';

const clip = (text, max) => String(text ?? '').trim().slice(0, max);

/** The body to send, or { error } when something needed is missing. */
function reportBody({ question, answer, reason, note, version } = {}) {
    const body = { question: clip(question, LIMITS.question), answer: clip(answer, LIMITS.answer), reason: String(reason || ''), note: clip(note, LIMITS.note), version: clip(version, LIMITS.version) };
    if (!body.question || !body.answer) {
        return { error: 'There is no answer to report.' };
    }
    if (!REASONS.includes(body.reason)) {
        return { error: 'Pick what is wrong with it first.' };
    }
    return { body };
}

/** Sends one report; always answers { ok, text } in words the person can read. */
async function sendReport(site, report, fetcher = fetch) {
    const made = reportBody(report);
    if (made.error) {
        return { ok: false, text: made.error };
    }
    try {
        const res = await fetcher(`${site}${ENDPOINT}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(made.body), signal: AbortSignal.timeout(15000) });
        if (res.ok) {
            return { ok: true, text: 'Sent. Thank you: this helps make Fyx’s answers better.' };
        }
        if (res.status === 429) {
            return { ok: false, text: 'You have sent a lot of reports today. Please try again tomorrow.' };
        }
        return { ok: false, text: 'The report did not go through. Please try again in a moment.' };
    } catch {
        return { ok: false, text: 'Could not reach the server. Check your connection and try again.' };
    }
}

module.exports = { REASONS, LIMITS, ENDPOINT, reportBody, sendReport };
