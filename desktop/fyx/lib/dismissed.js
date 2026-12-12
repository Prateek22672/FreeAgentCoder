'use strict';

/**
 * Things the person has answered with "Got it" (7 Dec 2026), so the same notice never comes back: a mail, a moment, a
 * reminder, a card. Only a short key is kept (for example "mail:<id>" or "moment:<id>"), never what the notice said, in one
 * small file on this computer. The newest 500 are kept; older ones fall off, which is fine because a notice that old is
 * gone from its source too.
 *
 * Pure with injected file functions, so it is tested without a disk. main.js builds one store with the real ones.
 */
const CAP = 500;
const KEY_MAX = 120;

const cleanKey = (key) => {
    // Too long is refused, not cut: two long keys that shared a start must never count as one.
    const k = String(key == null ? '' : key).trim();
    return k.length <= KEY_MAX && /^[\w:.@\-/+=]+$/.test(k) ? k : '';
};

/**
 * @param {string} file where the list is kept
 * @param {{ read?: (file: string) => any, write?: (file: string, value: any) => void, now?: () => number }} io
 */
function createStore(file, io = {}) {
    const read = io.read || (() => undefined);
    const write = io.write || (() => {});
    const now = io.now || Date.now;
    let list = null;

    const load = () => {
        if (list) {
            return list;
        }
        const raw = read(file);
        const entries = Array.isArray(raw && raw.items) ? raw.items : [];
        list = entries
            .filter((e) => e && typeof e.k === 'string' && cleanKey(e.k) === e.k)
            .map((e) => ({ k: e.k, at: Number.isFinite(e.at) ? e.at : 0 }))
            .slice(-CAP);
        return list;
    };
    const save = () => write(file, { v: 1, items: list });

    return {
        isDismissed(key) {
            const k = cleanKey(key);
            return !!k && load().some((e) => e.k === k);
        },
        /** True when the key is new (and was written); false for a key that is empty or already there. */
        dismiss(key) {
            const k = cleanKey(key);
            if (!k || this.isDismissed(k)) {
                return false;
            }
            load().push({ k, at: now() });
            if (list.length > CAP) {
                list = list.slice(-CAP);
            }
            save();
            return true;
        },
        /** Takes a key back (an "undo" within the card that said Got it). */
        undo(key) {
            const k = cleanKey(key);
            const before = load().length;
            list = load().filter((e) => e.k !== k);
            if (list.length !== before) {
                save();
                return true;
            }
            return false;
        },
        keys() {
            return load().map((e) => e.k);
        },
        /** Drops whatever is in memory, so the next question reads the file again. */
        reset() {
            list = null;
        },
    };
}

module.exports = { createStore, cleanKey, CAP };
