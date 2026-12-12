'use strict';

/**
 * What the Control Centre knows about the computer, and how it changes it (6 Dec 2026). Plain logic, no Electron: the host gives it the
 * system module (lib/sysctl.js) and it keeps the last answers, asks again only when told to (never on a timer), and turns every setter
 * into "did it work": true or false, never a throw, never a hang.
 *
 * A value nobody could read is null (dark mode, brightness) or 'none' (a radio), and the panel then does not show that module. Until the
 * first read has come back (`read` is false) the panel shows those modules dimmed, with no value.
 */

const mb = require('./menubar');

const READ_MS = 6000;
const SET_MS = { radio: 15_000, dark: 10_000, brightness: 10_000 };

/**
 * load(): the system module (or throws / returns null when it is not there); disabled: pictures and tests that must never touch the computer;
 * onChange(): something a read found differs (the open panel is told); onWifiSet(): the Wi-Fi radio was switched (the connection is re-read soon).
 */
function createSys({ load, disabled = false, log = () => undefined, onChange = () => undefined, onWifiSet = () => undefined, readMs = READ_MS, setMs = SET_MS } = {}) {
    let mod;
    let v = { read: false, dark: null, brightness: null, wifi: 'none', bluetooth: 'none' };
    let busy = null;
    // Keys being set right now: an older read must not undo them.
    const setting = new Set();
    let brightBusy = false;
    let brightNext = null;

    function system() {
        if (disabled) {
            return null;
        }
        if (mod === undefined) {
            try {
                mod = load ? load() || null : null;
            } catch (error) {
                log(`menu bar: system controls not available: ${error.message}`);
                mod = null;
            }
        }
        return mod;
    }

    /** One call into the system module that cannot throw and cannot hang: its answer, or null after `ms`. */
    function ask(name, args = [], ms = readMs) {
        const sc = system();
        if (!sc || typeof sc[name] !== 'function') {
            return Promise.resolve(null);
        }
        // Cleared as soon as the call answers; only a call that never does keeps it (for at most `ms`).
        let timer = 0;
        const late = new Promise((resolve) => {
            timer = setTimeout(() => resolve(null), ms);
        });
        const answer = (async () => sc[name](...args))().catch(() => null);
        return Promise.race([answer, late]).finally(() => clearTimeout(timer));
    }

    /** Reads dark mode, brightness and both radios once, in parallel. Joins a read that is already going. onChange() only if something differs. */
    function refresh() {
        if (busy) {
            return busy;
        }
        busy = (async () => {
            const [dark, brightness, wifi, bluetooth] = await Promise.all([ask('getDark'), ask('getBrightness'), ask('getRadio', ['wifi']), ask('getRadio', ['bluetooth'])]);
            const next = {
                read: true,
                dark: typeof dark === 'boolean' ? dark : null,
                brightness: Number.isFinite(brightness) ? Math.max(0, Math.min(100, Math.round(brightness))) : null,
                wifi: mb.radioState(wifi),
                bluetooth: mb.radioState(bluetooth),
            };
            for (const key of setting) {
                next[key] = v[key];
            }
            if (brightBusy) {
                next.brightness = v.brightness;
            }
            const changed = JSON.stringify(next) !== JSON.stringify(v);
            v = next;
            if (changed) {
                onChange();
            }
        })().finally(() => {
            busy = null;
        });
        return busy;
    }

    /** Wi-Fi or Bluetooth on or off; true only if the system said it was done (the stored value then follows it). */
    async function setRadio(kind, on) {
        if (kind !== 'wifi' && kind !== 'bluetooth') {
            return false;
        }
        setting.add(kind);
        try {
            const ok = !!(await ask('setRadio', [kind, !!on], setMs.radio));
            if (ok) {
                v = { ...v, [kind]: on ? 'on' : 'off' };
                if (kind === 'wifi') {
                    onWifiSet();
                }
            }
            return ok;
        } finally {
            setting.delete(kind);
        }
    }

    async function setDark(on) {
        setting.add('dark');
        try {
            const ok = !!(await ask('setDark', [!!on], setMs.dark));
            if (ok) {
                v = { ...v, dark: !!on };
            }
            return ok;
        } finally {
            setting.delete('dark');
        }
    }

    /**
     * Brightness 0..100 (whole). The newest value asked for is the one that ends up set: while a set is under way, later values wait and only
     * the last of them is sent. Resolves true for a value that was folded into one already under way.
     */
    async function setBrightness(level) {
        // A real number only: Number('') and Number(null) are 0, which would quietly turn the screen to its darkest.
        const n = typeof level === 'number' ? level : NaN;
        if (!Number.isInteger(n) || n < 0 || n > 100) {
            return false;
        }
        brightNext = n;
        if (brightBusy) {
            return true;
        }
        brightBusy = true;
        let ok = true;
        try {
            while (brightNext !== null) {
                const value = brightNext;
                brightNext = null;
                ok = !!(await ask('setBrightness', [value], setMs.brightness));
                if (ok) {
                    v = { ...v, brightness: value };
                }
            }
        } finally {
            brightBusy = false;
        }
        return ok;
    }

    return { values: () => v, refresh, setRadio, setDark, setBrightness, available: () => !!system() };
}

module.exports = { createSys };
