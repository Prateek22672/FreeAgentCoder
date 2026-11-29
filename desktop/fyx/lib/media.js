'use strict';

/**
 * What is playing, for the island's mini controls (the owner, 23 Nov: "show videos and music playing, pause and play,
 * mute, like a mini control centre"). lib/media-reader.ps1 (copied out to run) reads Windows' own "now playing" (as the volume flyout shows it)
 * and whether sound is muted, and writes a line whenever that changes; it only reads. The controls are the keyboard's
 * media keys (desk.mediaKey), so Windows sends them to whatever is playing: a browser's video, Spotify, VLC.
 */

const { spawn } = require('child_process');

/** A friendly name for the app from its id: "Chrome", "Spotify", "Edge". */
function appName(id) {
    const raw = String(id || '');
    const known = [[/spotify/i, 'Spotify'], [/chrome/i, 'Chrome'], [/msedge|edge/i, 'Edge'], [/firefox/i, 'Firefox'], [/brave/i, 'Brave'], [/vlc/i, 'VLC'], [/zunemusic|music/i, 'Media Player'], [/youtube/i, 'YouTube']];
    const hit = known.find(([re]) => re.test(raw));
    return hit ? hit[1] : raw.replace(/\.exe$/i, '').split(/[!\\.]/).filter(Boolean).pop() || '';
}

/** One line from the reader, made safe: what plays, from where, playing or paused, and muted or not. */
function parseMedia(line) {
    try {
        const s = JSON.parse(line);
        const status = String(s.status || 'none').toLowerCase();
        return { playing: status === 'playing', paused: status === 'paused', title: String(s.title || '').slice(0, 140), artist: String(s.artist || '').slice(0, 80), app: appName(s.app), muted: s.muted === true ? true : s.muted === false ? false : undefined, ...(s.volume !== undefined && s.volume !== null && Number.isFinite(Number(s.volume)) ? { volume: Math.max(0, Math.min(100, Math.round(Number(s.volume)))) } : {}), ...(Number(s.end) > 0 ? { position: Math.max(0, Number(s.position) || 0), end: Number(s.end) } : {}) };
    } catch {
        return null;
    }
}

/** Starts the reader; onChange gets each new state. Restarted if it ends, at most five times. Returns a stop function. */
function watchMedia(script, onChange, onRestart = () => undefined) {
    let child;
    let stopped = false;
    let restarts = 0;
    const start = () => {
        child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true });
        let buffer = '';
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk) => {
            buffer += chunk;
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop();
            for (const line of lines) {
                const state = parseMedia(line);
                if (state) {
                    onChange(state);
                }
            }
        });
        child.on('exit', () => {
            if (!stopped && restarts++ < 5) {
                onRestart();
                setTimeout(start, 30_000);
            }
        });
        child.on('error', () => undefined);
    };
    start();
    return () => {
        stopped = true;
        child?.kill();
    };
}

module.exports = { watchMedia, parseMedia, appName };
