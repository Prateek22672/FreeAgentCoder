'use strict';

// Ask ChatGPT / Ask Claude (12 Dec 2026): the owner wanted a draft to go to ChatGPT or Claude "directly ... so we
// automate the prompt so the answer will be perfectly able to copy". The prompt asks for the finished text only, so
// what comes back can be copied as it is. Nothing is sent until the person presses the button; the site opens in
// their own browser, signed in as themselves, and the same prompt is copied in case the site opens empty.

const SITES = {
    chatgpt: { name: 'ChatGPT', url: (q) => `https://chatgpt.com/?q=${encodeURIComponent(q)}` },
    claude: { name: 'Claude', url: (q) => `https://claude.ai/new?q=${encodeURIComponent(q)}` },
};

/** Long prompts make long addresses the sites refuse; the clipboard copy always has all of it. */
const URL_PROMPT_MAX = 5000;

function cut(text, max) {
    const t = String(text || '').trim();
    return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')} …` : t;
}

/**
 * The prompt for one draft.
 * @param {{ kind?: 'mail'|'whatsapp', to?: string, subject?: string, body?: string, replyTo?: { from?: string, subject?: string, text?: string } }} d
 * @returns {string} '' when there is nothing to ask about
 */
function draftPrompt(d = {}) {
    const isMail = d.kind !== 'whatsapp';
    const what = isMail ? 'email' : 'WhatsApp message';
    const body = String(d.body || '').trim();
    const reply = d.replyTo && String(d.replyTo.text || '').trim() ? d.replyTo : null;
    if (!body && !reply) {
        return '';
    }
    const lines = [];
    if (body) {
        lines.push(
            `Please improve my ${what}${reply ? ' reply' : ''}. Keep my meaning and every fact, name, date, time, amount and link exactly as I wrote them. Fix grammar and spelling and make it clear, ${isMail ? 'polite and professional' : 'friendly and natural'}. Keep it about the same length and in the same language. Do not add promises or details I did not write.`,
        );
    } else {
        lines.push(`Please write a short, polite ${what} reply to the message below. Where I need to add something only I know, leave it in [square brackets].`);
    }
    lines.push(`Reply with only the final ${what}${isMail && !reply ? ', with a "Subject:" line first' : ''}, no explanation, so I can copy it straight away.`);
    const head = [...(d.to ? [`To: ${cut(d.to, 120)}`] : []), ...(isMail && d.subject ? [`Subject: ${cut(d.subject, 200)}`] : [])];
    if (head.length) {
        lines.push('', ...head);
    }
    if (body) {
        lines.push('', 'My draft:', '"""', cut(body, 3000), '"""');
    }
    if (reply) {
        lines.push('', `The message I am replying to${reply.from ? ` (from ${cut(reply.from, 80)})` : ''}:`, '"""', cut(reply.text, body ? 1200 : 2500), '"""');
    }
    return lines.join('\n');
}

/**
 * Where to open for a site and prompt.
 * @param {'chatgpt'|'claude'} who
 * @param {string} prompt
 */
function askUrl(who, prompt) {
    const site = SITES[who];
    if (!site || !prompt) {
        return '';
    }
    return site.url(prompt.length > URL_PROMPT_MAX ? cut(prompt, URL_PROMPT_MAX) : prompt);
}

/** What "Polish with Fyx" tells the model. The answer is checked with lostFacts (lib/tidy.js) before it is used. */
const POLISH_SYSTEM =
    'You correct and polish short messages for the person who wrote them. Keep their meaning and every fact, name, date, time, amount, link and email address exactly. Fix grammar, spelling and punctuation, and make it clear and polite in the same tone and language. Keep it about the same length. Never add facts, promises, greetings or sign-offs they did not write. Reply with the corrected text only, nothing before or after it.';

module.exports = { SITES, draftPrompt, askUrl, POLISH_SYSTEM, URL_PROMPT_MAX };
