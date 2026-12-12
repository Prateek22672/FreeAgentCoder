'use strict';

/**
 * "Hey Fyx" that keeps waking for nothing gets harder to wake (5 Dec: a real user's Fyx woke during phone calls and when
 * people nearby talked). A wake that is followed by no request is an empty wake: the bar closes by itself, quietly, and
 * after two of them within five minutes the bar to wake is raised for half an hour. A wake that did lead to a request
 * forgets the empty ones, since then the listener was right.
 *
 * The bar never goes below FLOOR, whatever the person's own setup said: under it, ordinary talk woke Fyx
 * (test/wake-check.js measures it). scripts/wake.ps1 holds the same floor.
 */

const FLOOR = 0.6;
const CEILING = 0.85;
const EMPTY_LIMIT = 2;
const EMPTY_WINDOW = 5 * 60_000;
const RAISE_FOR = 30 * 60_000;
const RAISE_BY = 0.1;

/** The bar a person's own three tries set: just under the weakest, never under FLOOR or over CEILING. */
function barFromTries(confidences) {
    const heard = (Array.isArray(confidences) ? confidences : []).map(Number).filter((c) => c > 0 && c <= 1);
    if (!heard.length) {
        return null;
    }
    return Number(Math.max(FLOOR, Math.min(CEILING, Math.min(...heard) * 0.85)).toFixed(2));
}

function createWakeGuard({ now = Date.now } = {}) {
    let empties = [];
    let raisedUntil = 0;
    return {
        /** The bar to wake right now, from the person's own bar. */
        bar(own) {
            const base = Math.max(FLOOR, Math.min(CEILING, Number(own) || FLOOR));
            return Number((now() < raisedUntil ? Math.min(0.95, base + RAISE_BY) : base).toFixed(2));
        },
        /** Whether the bar is raised now, and until when. */
        raised: () => (now() < raisedUntil ? raisedUntil : 0),
        /** A wake with no request after it. True when this one raised the bar. */
        empty() {
            const t = now();
            empties = empties.filter((at) => t - at < EMPTY_WINDOW);
            empties.push(t);
            if (empties.length >= EMPTY_LIMIT && t >= raisedUntil) {
                empties = [];
                raisedUntil = t + RAISE_FOR;
                return true;
            }
            return false;
        },
        /** A wake that led to a request: the listener was right. */
        used() {
            empties = [];
        },
    };
}

module.exports = { FLOOR, CEILING, EMPTY_LIMIT, EMPTY_WINDOW, RAISE_FOR, RAISE_BY, barFromTries, createWakeGuard };
