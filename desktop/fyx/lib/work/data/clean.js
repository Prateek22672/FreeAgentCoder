'use strict';

/**
 * Copied text made clean: what PDFs, web pages, Word, WhatsApp and chatbots leave behind.
 *   - zero-width characters and soft hyphens (a zero-width joiner stays where Hindi or an emoji needs it)
 *   - non-breaking and odd-width spaces, runs of spaces, spaces before , . ; : ! ?
 *   - curly quotes and apostrophes made straight
 *   - bullets from Word and PDFs (•, ◦, ▪, , o-tab) made "- ", or dropped when asked
 *   - markdown made plain: **bold**, # headings, [text](link), `code`, > quotes, --- lines
 *   - words broken over two lines with a hyphen joined again ("infor-\nmation" → "information")
 *   - lines a PDF wrapped in the middle of a sentence joined back, while short lines (an address, a list) stay
 *   - three or more blank lines made one
 * clean() returns { text, changes } where changes counts what it fixed, for the one-line summary.
 */

const { stripInlineMarkdown } = require('./formats');

const BULLET_RE = /^(\s*)(?:[•◦▪▫●○■□‣⁃∙·➢➤►▶✓✔✗❖◆◇★☆]|[]|o\t|[-*+](?=\s))\s*/u;
const NUMBERED_RE = /^\s*(?:\d{1,3}|[a-zA-Z]|[ivxIVX]{1,4})[.)]\s+/;
// Hyphenated words that are hyphenated anyway: "well-\nknown" stays "well-known".
const KEEP_HYPHEN = new Set(['self', 'well', 'ex', 'non', 'all', 'half', 'cross', 'multi', 'full', 'part', 'high', 'low', 'long', 'short', 'co', 'pre', 'post', 'anti', 'semi', 'sub', 'inter', 'e', 'x', 'up', 'one', 'two', 'three', 'first', 'second', 'third', 'end', 'state', 'real', 'time']);
const INDIC_OR_EMOJI = /[ऀ-෿‍\u{1F000}-\u{1FAFF}☀-➿️]/u;

function count(changes, key, n = 1) {
    if (n > 0) {
        changes[key] = (changes[key] || 0) + n;
    }
}

function replaceCounting(text, re, by, changes, key) {
    let n = 0;
    const out = text.replace(re, (...args) => {
        n++;
        return typeof by === 'function' ? by(...args) : by;
    });
    count(changes, key, n);
    return out;
}

/**
 * @param {string} input
 * @param {{ bullets?: 'dash'|'drop', joinLines?: boolean, markdown?: boolean, quotes?: boolean }} [options]
 */
function clean(input, options = {}) {
    const changes = {};
    let t = String(input || '');
    const before = t;
    t = t.replace(/\r\n?/g, '\n');

    // Invisible characters. A zero-width joiner or non-joiner is kept between Indic letters and inside emoji, where
    // it changes how the text looks.
    t = replaceCounting(t, /[​⁠﻿­᠎]/g, '', changes, 'invisible');
    t = t.replace(/(.?)([‌‍])(.?)/gu, (whole, a, zw, b) => {
        if (INDIC_OR_EMOJI.test(a) || INDIC_OR_EMOJI.test(b)) {
            return whole;
        }
        count(changes, 'invisible');
        return a + b;
    });
    if (!/[֐-ࣿ]/.test(t)) {
        t = replaceCounting(t, /[‎‏‪-‮⁦-⁩]/g, '', changes, 'invisible');
    }

    // Word's second-level bullet pastes as "o" and a tab; read it as a bullet before tabs become spaces.
    t = t.replace(/^([ \t]*)o\t+(?=\S)/gm, '$1• ');
    // Odd spaces into plain ones.
    t = replaceCounting(t, /[  -   　]/g, ' ', changes, 'spaces');
    t = t.replace(/\t+(?=\S)/g, (m, at, s) => (at === 0 || s[at - 1] === '\n' ? m : ' '));

    if (options.quotes !== false) {
        t = replaceCounting(t, /[‘’‚‛]/g, "'", changes, 'quotes');
        t = replaceCounting(t, /[“”„‟″«»]/g, '"', changes, 'quotes');
    }

    const lines = t.split('\n');
    const out = [];
    for (let raw of lines) {
        let line = raw.replace(/[ \t]+$/g, '');
        if (options.markdown !== false) {
            const was = line;
            line = line
                .replace(/^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/, '$1')
                .replace(/^\s{0,3}>\s?/, '')
                .replace(/^\s{0,3}([-*_])(\s*\1){2,}\s*$/, '');
            line = stripInlineMarkdown(line);
            if (line !== was) {
                count(changes, 'markdown');
            }
        }
        const bullet = BULLET_RE.exec(line);
        if (bullet && line.slice(bullet[0].length).trim()) {
            const rest = line.slice(bullet[0].length);
            const marker = bullet[0].trim();
            if (options.bullets === 'drop') {
                line = rest;
                count(changes, 'bullets');
            } else if (marker !== '-') {
                line = `- ${rest}`;
                count(changes, 'bullets');
            } else {
                line = `- ${rest}`;
            }
        } else if (bullet && !line.slice(bullet[0].length).trim() && !/^\s*-\s*$/.test(line)) {
            line = '';
            count(changes, 'bullets');
        }
        // Runs of spaces inside a line; a space before punctuation.
        const squeezed = line.replace(/(\S) {2,}/g, '$1 ').replace(/^ +/, '').replace(/ +([,.;:!?])(?=\s|$)/g, '$1');
        if (squeezed !== line) {
            count(changes, 'spaces');
        }
        line = squeezed;
        // Stray private-use symbols a PDF leaves in the middle of text.
        line = replaceCounting(line, /[-]/g, '', changes, 'bullets');
        out.push(line);
    }

    // Join words broken with a hyphen at the end of a line, and sentences a PDF wrapped mid-way.
    const joined = [];
    const lengths = out.filter((l) => l.trim()).map((l) => l.length).sort((a, b) => a - b);
    const typical = lengths.length ? lengths[Math.floor(lengths.length * 0.75)] : 0;
    for (let i = 0; i < out.length; i++) {
        let line = out[i];
        while (i + 1 < out.length) {
            const next = out[i + 1];
            const hy = /(\p{L}+)-$/u.exec(line);
            if (hy && /^\p{Ll}/u.test(next) && !BULLET_RE.test(next)) {
                const word = hy[1].toLowerCase();
                line = KEEP_HYPHEN.has(word) ? line + next : line.slice(0, -1) + next;
                count(changes, 'hyphens');
                i++;
                continue;
            }
            if (options.joinLines !== false && shouldJoin(line, next, typical)) {
                line = `${line} ${next.trim()}`;
                count(changes, 'lineBreaks');
                i++;
                continue;
            }
            break;
        }
        joined.push(line);
    }

    // Blank lines: never more than one in a row, none at the ends.
    let text = joined.join('\n').replace(/\n{3,}/g, () => {
        count(changes, 'blankLines');
        return '\n\n';
    });
    text = text.replace(/^\n+|\n+$/g, '');
    return { text, changed: text !== before.replace(/\r\n?/g, '\n'), changes };
}

/**
 * A line a PDF or an email wrapped in the middle of a sentence: long (near the usual width), not ending a sentence or a
 * label, followed by a line that carries on (not a list item, not blank).
 */
function shouldJoin(line, next, typical) {
    if (!line.trim() || !next.trim()) {
        return false;
    }
    if (BULLET_RE.test(next) || NUMBERED_RE.test(next)) {
        return false;
    }
    if (/[.!?:;।]["')\]]?$/.test(line.trim())) {
        return false;
    }
    if (typical < 40 || line.length < typical * 0.8 || line.length < 40) {
        return false;
    }
    // Looks like the next line starts a new heading or name ("Contact Us", "Rahul Sharma") only if it is short and
    // Title Case; a sentence going on usually starts lower-case or is long.
    const first = next.trim();
    if (/^\p{Lu}/u.test(first) && first.length < 30 && !/[,.]/.test(first)) {
        return false;
    }
    return true;
}

/** One plain line about what clean() fixed. */
function describe(changes) {
    const parts = [];
    const say = (key, one, many) => {
        if (changes[key]) {
            parts.push(changes[key] === 1 ? one : many.replace('#', changes[key]));
        }
    };
    say('spaces', 'extra spaces', 'extra spaces in # places');
    say('lineBreaks', 'one broken line joined', '# broken lines joined');
    say('hyphens', 'one split word joined', '# split words joined');
    say('quotes', 'curly quotes straightened', '# curly quotes straightened');
    say('invisible', 'one invisible character removed', '# invisible characters removed');
    say('bullets', 'bullets tidied', '# bullets tidied');
    say('markdown', 'markdown removed', 'markdown removed from # lines');
    say('blankLines', 'extra blank lines removed', 'extra blank lines removed');
    return parts.length ? parts.join(', ') : 'nothing needed fixing';
}

module.exports = { clean, describe };
