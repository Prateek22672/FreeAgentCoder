'use strict';

/**
 * A shortcut as the person reads it on their own keyboard (12 Dec 2026, the Mac tester). Plain logic with no Electron.
 * An accelerator is written the Electron way ("Control+Alt+Space"); a Windows keyboard has Ctrl, Alt and a Windows key, a
 * Mac has Control, Option and Command, so a Mac is told "Control+Option+Space" and never an "Alt" it cannot find.
 */
function shortcutText(accel, platform = process.platform) {
    const text = String(accel || '');
    if (platform === 'darwin') {
        return text.replace(/CommandOrControl/g, 'Command').replace(/\b(Cmd|Super|Meta)\b/g, 'Command').replace(/\bAlt\b/g, 'Option');
    }
    return text.replace(/CommandOrControl/g, 'Ctrl').replace(/Control/g, 'Ctrl').replace(/\b(Super|Meta)\b/g, 'Win');
}

module.exports = { shortcutText };
