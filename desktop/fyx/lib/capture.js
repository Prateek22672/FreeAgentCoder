'use strict';

/**
 * Fyx kept out of screenshots, recordings and screen sharing while it stays on the screen (0.8.42, the owner's spec of
 * 24 Nov). Electron's setContentProtection asks Windows to leave a window out of every capture (its display affinity,
 * WDA_EXCLUDEFROMCAPTURE): the window is still drawn on the monitor and still takes clicks, and what is behind it is
 * captured in its place. Windows has had that since Windows 10 version 2004 (build 19041); before it, the only kind was
 * WDA_MONITOR, which shows a black box in the capture instead, so Fyx does not use it there.
 *
 * Electron's isContentProtected() only repeats what it was asked, so the status shown is read back from Windows itself
 * (GetWindowDisplayAffinity): a failure is never reported as working.
 */

/** Windows' display affinities, as GetWindowDisplayAffinity answers. */
const WDA_NONE = 0x0;
const WDA_MONITOR = 0x1;
const WDA_EXCLUDEFROMCAPTURE = 0x11;

/** The first Windows build that leaves a window out of captures rather than blacking it out. */
const FIRST_BUILD = 19041;

/** Whether this Windows can leave a window out of captures: { ok, why }. */
function captureSupport(platform, release) {
    if (platform !== 'win32') {
        return { ok: false, why: 'only on Windows for now' };
    }
    const build = Number(String(release || '').split('.')[2]);
    if (!Number.isFinite(build) || build < FIRST_BUILD) {
        return { ok: false, why: 'needs Windows 10 version 2004 or later' };
    }
    return { ok: true, why: '' };
}

/**
 * What Settings shows: 'on', 'off' or 'unavailable', with why. wanted is the setting; affinities are what Windows answered
 * for each Fyx window ON THE SCREEN (null when it could not be read). Only those count: Chromium sets a window's affinity
 * as it is shown (DesktopWindowTreeHostWin::Show), and a hidden window keeps whatever it had last, which no capture sees.
 * Chromium also leaves the exclusion off in a Remote Desktop session (remote).
 */
function captureStatus({ wanted, support, affinities = [], remote = false }) {
    if (!support.ok) {
        return { state: 'unavailable', why: support.why };
    }
    if (!wanted) {
        return { state: 'off', why: '' };
    }
    if (remote) {
        return { state: 'unavailable', why: 'Windows does not allow it over Remote Desktop' };
    }
    if (!affinities.length) {
        return { state: 'on', why: '' };
    }
    if (affinities.every((a) => a === WDA_EXCLUDEFROMCAPTURE)) {
        return { state: 'on', why: '' };
    }
    if (affinities.some((a) => a === WDA_MONITOR)) {
        return { state: 'unavailable', why: 'Windows would black it out instead of leaving it out' };
    }
    return { state: 'unavailable', why: 'Windows did not accept it for every Fyx window' };
}

/**
 * Whether the floating button is put away by the person, and how: 'now' (until shown again or Fyx restarts), 'until'
 * (a time, kept across restarts), 'off' (until switched back on, kept across restarts). Null when it is not.
 */
function floatHidden({ float, floatHiddenUntil = 0 }, now, hiddenNow = false) {
    if (float === false) {
        return { how: 'off' };
    }
    if (Number(floatHiddenUntil) > now) {
        return { how: 'until', until: Number(floatHiddenUntil) };
    }
    if (hiddenNow) {
        return { how: 'now' };
    }
    return null;
}

module.exports = { WDA_NONE, WDA_MONITOR, WDA_EXCLUDEFROMCAPTURE, FIRST_BUILD, captureSupport, captureStatus, floatHidden };
