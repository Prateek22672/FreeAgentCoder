export type DesktopOs = 'win' | 'mac' | 'linux';

/**
 * The visitor's computer, from what their browser says (30 Nov 2026, the owner: every tester saw all three Fyx downloads
 * and had to find theirs). Phones, tablets and Chromebooks get no mark: Fyx is not for them.
 */
export function desktopOs(text: string): DesktopOs | null {
    const p = text.toLowerCase();
    if (/android|iphone|ipad|cros/.test(p)) {
        return null;
    }
    if (/\bwin/.test(p)) {
        return 'win';
    }
    if (/mac/.test(p)) {
        return 'mac';
    }
    if (/linux|x11/.test(p)) {
        return 'linux';
    }
    return null;
}
