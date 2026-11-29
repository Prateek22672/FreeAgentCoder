import { spawn } from 'node:child_process';

/**
 * A notification from the operating system, for when the person is in another
 * window. A task asked to run a command ten minutes in while they worked in a
 * browser, and waited five minutes for an answer nobody saw; tasks that finish
 * or pause for Continue went unseen the same way. Best effort: nothing happens
 * where the system has no way to show one.
 */

/** Windows: a toast through Windows PowerShell's own app id, so nothing has to be installed. */
const WINDOWS_TOAST = [
    '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null',
    '[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null',
    '$t = [System.Security.SecurityElement]::Escape($env:FAC_TITLE)',
    '$b = [System.Security.SecurityElement]::Escape($env:FAC_BODY)',
    '$xml = New-Object Windows.Data.Xml.Dom.XmlDocument',
    // The system's soft sound, or none: the Reminder chime it used rang at every finish and pause (the owner, 28 Nov:
    // "annoying sounds coming all of a sudden").
    '$a = "<audio src=\'ms-winsoundevent:Notification.Default\'/>"',
    'if ($env:FAC_SOUND -eq \'silent\') { $a = "<audio silent=\'true\'/>" }',
    '$xml.LoadXml("<toast><visual><binding template=\'ToastGeneric\'><text>$t</text><text>$b</text></binding></visual>$a</toast>")',
    "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show([Windows.UI.Notifications.ToastNotification]::new($xml))",
].join('; ');

const appleText = (text: string) => `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** The command that shows it on this platform, or undefined where there is none. */
export function notifyCommand(platform: NodeJS.Platform, title: string, body: string, sound: NotifySound = 'silent'): { file: string; args: string[]; env?: Record<string, string> } | undefined {
    switch (platform) {
        case 'win32':
            // The words go in through the environment, never into the script, so no quote in them can change it.
            return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WINDOWS_TOAST], env: { FAC_TITLE: title, FAC_BODY: body, FAC_SOUND: sound } };
        case 'darwin':
            return { file: 'osascript', args: ['-e', `display notification ${appleText(body)} with title ${appleText(title)}${sound === 'silent' ? '' : ' sound name "Glass"'}`] };
        case 'linux':
            return { file: 'notify-send', args: ['--app-name=FreeAgentCoder', title, body] };
        default:
            return undefined;
    }
}

/** Silent unless asked for (the owner, 28 Nov: "no more annoying sounds"): the toast shows, nothing rings. */
export type NotifySound = 'soft' | 'silent';

/**
 * The guard on system notifications (the owner, 29 Nov: one glitch that repeats is enough for a person to delete the
 * product): at most one every 90 seconds, and never the same one twice in ten minutes, whatever calls it and however often.
 */
const NOTIFY_GAP_MS = 90_000;
const SAME_NOTE_MS = 10 * 60_000;
let lastNotifyAt = 0;
const recentNotes = new Map<string, number>();

export function mayNotify(title: string, body: string, now = Date.now()): boolean {
    const key = `${title}\n${body}`;
    for (const [note, at] of recentNotes) {
        if (now - at > SAME_NOTE_MS) {
            recentNotes.delete(note);
        }
    }
    if (now - lastNotifyAt < NOTIFY_GAP_MS || recentNotes.has(key)) {
        return false;
    }
    lastNotifyAt = now;
    recentNotes.set(key, now);
    return true;
}

export function notifySystem(title: string, body: string, platform: NodeJS.Platform = process.platform, sound: NotifySound = 'silent'): void {
    if (!mayNotify(title, body)) {
        return;
    }
    const command = notifyCommand(platform, title.slice(0, 120), body.slice(0, 240), sound);
    if (!command) {
        return;
    }
    try {
        const child = spawn(command.file, command.args, { env: { ...process.env, ...command.env }, stdio: 'ignore', windowsHide: true, detached: false });
        child.on('error', () => undefined);
        child.unref();
    } catch {
        // No notifier on this system: the message in VS Code still shows.
    }
}
