'use strict';
/*
 * The Fyx mark for the small buttons Fyx puts inside other apps' windows (12 Dec 2026, the owner, on the dot in a WhatsApp message
 * box: "the logo is not perfect, it looks so cheap ... that's so big, we can make it 40% smaller"). The dot used the letters "F."
 * in a system font, which is not the logo; this is the logo itself (build/icon.svg: the white tile, the orange F and its dot), drawn
 * as a picture so it stays sharp at 18 px. No script, no outside address.
 */

const MARK_ORANGE = '#d97757';

/** The logo as an inline picture that fills its box; the box decides the size. */
const MARK_SVG = `<svg viewBox="0 0 120 120" width="100%" height="100%" aria-hidden="true" focusable="false"><rect x=".75" y=".75" width="118.5" height="118.5" rx="28" fill="#ffffff"/><g transform="translate(60 60) scale(1.5) translate(-59.5 -60)" fill="${MARK_ORANGE}"><rect x="42" y="40" width="9" height="40" rx="4.5"/><rect x="42" y="40" width="34" height="9" rx="4.5"/><rect x="42" y="56" width="24" height="9" rx="4.5"/><circle cx="72" cy="75" r="5.5"/></g></svg>`;

module.exports = { MARK_SVG, MARK_ORANGE };
