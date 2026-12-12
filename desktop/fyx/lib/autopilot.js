'use strict';

/**
 * The autopilot (12 Dec 2026, the owner: "controls my browser ... skip ads by agentically clicking the skip buttons"): small chores in
 * the browser in front, done by pressing the page's own buttons the way the person would. Today: the Skip button on a YouTube ad, and
 * Skip Intro / Skip Recap on a streaming site. Nothing is read from the page but the names of its buttons, nothing is typed, and only the
 * skip buttons the UIA helper names itself (lib/work/forms/uia.ps1, $SKIPS) can be pressed. A page is looked at only while its tab is
 * the window in front, every few seconds, and a press is never repeated within a few seconds.
 */

const BROWSER_TITLE = /(Google Chrome|Microsoft\W*Edge|Brave|Mozilla Firefox|Opera|Vivaldi)$/;

/** Which chore a page's title asks for. */
const RULES = [
    { id: 'youtube', title: /\s-\sYouTube(\s-\s[^-]+)?$/i, mode: 'ad', what: 'an ad' },
    { id: 'streaming', title: /(Netflix|Prime Video|Hotstar|Disney\+|Hulu|Max)\b/i, mode: 'intro', what: 'an intro' },
];

/** The rule for a browser window's title, or null: only a browser, with the browser's own name taken off first. */
function ruleOf(title) {
    if (!BROWSER_TITLE.test(title || '')) {
        return null;
    }
    // Edge with several tabs: "Kesariya - YouTube and 4 more pages - Personal - Microsoft Edge" (12 Dec audit, finding 18).
    const page = String(title).replace(BROWSER_TITLE, '').replace(/\s*[-\u2013\u2014]\s*$/, '').replace(/\s+and \d+ more (?:pages?|tabs?)\b/i, '').trim();
    return RULES.find((r) => r.title.test(page)) || null;
}

// About once a second (12 Dec 2026, the owner: the skip lagged until they moved the pointer). The look is the player only now (uia.ps1
// Skip-Fast), about a tenth of a second, so this costs little; a second ad's Skip comes 5 s after the first was pressed.
const LOOK_EVERY = 900;
const AFTER_PRESS = 3500;

/**
 * @param {{ skip: (hwnd: number, mode: string) => Promise<string>, now?: () => number, counted?: (what: string) => void }} deps
 */
function createAutopilot({ skip, now = Date.now, counted = () => {} }) {
    let busy = false;
    let lastLook = 0;
    let lastPress = 0;
    // A look on a heavy page takes longer: the next waits four times as long as the last took (at most 4 s), so it stays a small part of a core.
    let gap = LOOK_EVERY;
    return {
        RULES,
        /** Which rule the window in front falls under, or null. */
        ruleFor(front, title) {
            return front && front.hwnd ? ruleOf(title) : null;
        },
        /** One look at the page in front; the words for what was done ("Skipped an ad"), or null. */
        async tick(front, title) {
            const rule = this.ruleFor(front, title);
            const at = now();
            if (!rule || busy || at - lastLook < gap || at - lastPress < AFTER_PRESS) {
                return null;
            }
            busy = true;
            lastLook = at;
            try {
                const name = await skip(Number(front.hwnd), rule.mode);
                gap = Math.min(4_000, Math.max(LOOK_EVERY, (now() - at) * 4));
                if (!name) {
                    return null;
                }
                lastPress = now();
                counted(rule.what);
                return `Skipped ${rule.what}`;
            } finally {
                busy = false;
            }
        },
    };
}

/**
 * The person asking for it in words ("skip my yt ads", "stop skipping ads", 12 Dec 2026: the bar's model answered "I can't skip
 * YouTube ads, try an ad blocker"). Returns { on: true|false, mode } or null when the line is about something else.
 */
const SKIP_WORDS = /\b(?:skip|skipping|skips)\b/i;
const ADS = /\b(?:ads?|adverts?|advertisements?|commercials?)\b/i;
const INTROS = /\b(?:intros?|recaps?|openings?)\b/i;
// Off only when the "no" is on the skipping itself: "stop skipping ads", "don't skip", "turn off ad skip". "I don't like ads, skip them"
// turns it on (12 Dec audit, finding 8: any "don't" in the line turned it off).
const STOP = /\b(?:stop|don['’]?t|do not|no more|never|quit|turn off|switch off|disable|pause)\s+(?:(?:the|my|ad|ads|auto|yt|youtube)\s+){0,2}(?:skip|skipping|skips)\b|\b(?:skip|skipping)\b[^.,!?]{0,20}\b(?:off|disabled)\b/i;
function skipAsk(text) {
    const line = String(text || '').trim();
    if (!line || line.length > 80 || !SKIP_WORDS.test(line) || !(ADS.test(line) || INTROS.test(line))) {
        return null;
    }
    return { on: !STOP.test(line), mode: ADS.test(line) ? 'ad' : 'intro' };
}

module.exports = { createAutopilot, RULES, BROWSER_TITLE, skipAsk, ruleOf };
