'use strict';

/**
 * What VS Code remembers, read only (found on this machine, 9 Dec 2026):
 *   %APPDATA%\Code\User\globalStorage\state.vscdb   SQLite; key history.recentlyOpenedPathsList = { entries: [{ folderUri |
 *                                                   workspace.configPath | fileUri }] }, newest first. It can be missing:
 *                                                   on this machine it had been cleared (only a freed index entry left).
 *   %APPDATA%\Code\User\globalStorage\storage.json  windowsState.lastActiveWindow / openedWindows, backupWorkspaces.
 *   %APPDATA%\Code\User\workspaceStorage\<id>\      workspace.json ({ folder } or { workspace }), and state.vscdb whose
 *                                                   file time is when that workspace was last used, and whose
 *                                                   history.entries lists the files opened there, newest first.
 * The same layout for Insiders ("Code - Insiders"), VSCodium and Cursor. Remote folders (WSL, SSH) are left out.
 */

const nodePath = require('path');
const { readItemTable } = require('./sqlite');

const FLAVOURS = [
    { dir: 'Code', label: 'VS Code' },
    { dir: 'Code - Insiders', label: 'VS Code Insiders' },
    { dir: 'VSCodium', label: 'VSCodium' },
    { dir: 'Cursor', label: 'Cursor' },
];

/** file:///c%3A/My%20Projects/x → C:\My Projects\x. Anything not a local file URI → undefined. */
function uriToPath(uri) {
    const m = /^file:\/\/\/([a-z])(?::|%3a)(\/.*)?$/i.exec(String(uri || ''));
    if (m) {
        let rest;
        try {
            rest = decodeURIComponent(m[2] || '/');
        } catch {
            return undefined;
        }
        return `${m[1].toUpperCase()}:${rest.replace(/\//g, '\\')}`.replace(/\\$/, '') || undefined;
    }
    // A share: file://server/share/folder.
    const unc = /^file:\/\/([^/]+)(\/.+)$/i.exec(String(uri || ''));
    if (unc && unc[1]) {
        try {
            return `\\\\${unc[1]}${decodeURIComponent(unc[2]).replace(/\//g, '\\')}`;
        } catch {
            return undefined;
        }
    }
    return undefined;
}

/** The VS Code installs that have kept data on this computer: [{ dir, label, home }]. */
async function homes(ctx) {
    const appData = ctx.appData || (ctx.env || process.env).APPDATA;
    if (!appData) {
        return [];
    }
    const found = [];
    for (const f of FLAVOURS) {
        const home = nodePath.join(appData, f.dir, 'User');
        try {
            await ctx.fs.access(home);
            found.push({ ...f, home });
        } catch {
            // Not installed (or never run).
        }
    }
    return found;
}

/** A DB's ItemTable, from the file or (torn while VS Code saves) its .backup. */
async function readDb(ctx, file, keys) {
    for (const f of [file, `${file}.backup`]) {
        try {
            return readItemTable(await ctx.fs.readFile(f), keys);
        } catch {
            // Missing, locked or torn: try the backup.
        }
    }
    return undefined;
}

/**
 * Recently used folders and workspaces, newest first: [{ folder, name, lastUsed?, app, storageId? , workspaceFile? }].
 * Folders that are not on this computer any more are left out (counted in `missing`).
 */
async function recentWorkspaces(ctx, { limit = 20 } = {}) {
    const found = await homes(ctx);
    const byFolder = new Map();
    const notes = [];
    let missing = 0;
    const add = (folder, info) => {
        if (!folder) {
            return;
        }
        const key = folder.toLowerCase();
        const had = byFolder.get(key);
        if (!had) {
            byFolder.set(key, { folder, name: nodePath.win32.basename(folder), ...info });
        } else {
            had.lastUsed = Math.max(had.lastUsed || 0, info.lastUsed || 0) || undefined;
            had.rank = Math.min(had.rank ?? Infinity, info.rank ?? Infinity);
            had.storageId = had.storageId || info.storageId;
            had.storageHome = had.storageHome || info.storageHome;
        }
    };
    for (const h of found) {
        // 1. The recent list itself.
        const db = await readDb(ctx, nodePath.join(h.home, 'globalStorage', 'state.vscdb'), ['history.recentlyOpenedPathsList']);
        const raw = db && db.get('history.recentlyOpenedPathsList');
        if (raw) {
            try {
                const entries = JSON.parse(raw).entries || [];
                entries.forEach((e, i) => {
                    const folder = uriToPath(e.folderUri);
                    const ws = e.workspace && uriToPath(e.workspace.configPath);
                    if (folder) {
                        add(folder, { app: h.label, rank: i });
                    } else if (ws) {
                        add(nodePath.win32.dirname(ws), { app: h.label, rank: i, workspaceFile: ws });
                    }
                });
            } catch {
                notes.push(`${h.label}'s recent list could not be read`);
            }
        } else {
            notes.push(`${h.label} keeps no recent list (it may have been cleared)`);
        }
        // 2. Open windows.
        try {
            const storage = JSON.parse(await ctx.fs.readFile(nodePath.join(h.home, 'globalStorage', 'storage.json'), 'utf8'));
            const ws = storage.windowsState || {};
            for (const w of [ws.lastActiveWindow, ...(ws.openedWindows || [])]) {
                add(w && uriToPath(w.folder), { app: h.label, rank: 0.5 });
            }
        } catch {
            // No storage.json: an install that never opened a window.
        }
        // 3. Every workspace VS Code kept state for, dated by when that state was last written.
        const wsRoot = nodePath.join(h.home, 'workspaceStorage');
        let ids = [];
        try {
            ids = await ctx.fs.readdir(wsRoot);
        } catch {
            ids = [];
        }
        await Promise.all(
            ids.map(async (id) => {
                try {
                    const meta = JSON.parse(await ctx.fs.readFile(nodePath.join(wsRoot, id, 'workspace.json'), 'utf8'));
                    const folder = uriToPath(meta.folder) || (uriToPath(meta.workspace) && nodePath.win32.dirname(uriToPath(meta.workspace)));
                    if (!folder) {
                        return;
                    }
                    let lastUsed;
                    try {
                        lastUsed = (await ctx.fs.stat(nodePath.join(wsRoot, id, 'state.vscdb'))).mtimeMs;
                    } catch {
                        lastUsed = undefined;
                    }
                    add(folder, { app: h.label, lastUsed, storageId: id, storageHome: h.home });
                } catch {
                    // A half-written workspace.json.
                }
            }),
        );
    }
    const all = [...byFolder.values()].sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0) || (a.rank ?? Infinity) - (b.rank ?? Infinity));
    const out = [];
    for (const w of all) {
        if (out.length >= limit) {
            break;
        }
        try {
            if ((await ctx.fs.stat(w.folder)).isDirectory()) {
                out.push(w);
                continue;
            }
        } catch {
            // Gone (a deleted test run, an unplugged drive).
        }
        missing++;
    }
    return { list: out, installs: found.map((h) => h.label), missing, notes };
}

/** Files nobody edits in VS Code: an installer, a spreadsheet, a picture opened once to look at. */
const NOT_TEXT = /\.(?:exe|msi|msix|dll|zip|7z|rar|gz|xlsx?|docx?|pptx?|pdf|png|jpe?g|gif|webp|ico|bmp|mp[34]|mov|avi|mkv|wav|vsix|bin|iso|woff2?|ttf)$/i;

/** The files last opened in one workspace, newest first, only those inside `folder` and still there. */
async function recentEditorFiles(ctx, workspace, { limit = 3 } = {}) {
    if (!workspace || !workspace.storageId || !workspace.storageHome) {
        return [];
    }
    const db = await readDb(ctx, nodePath.join(workspace.storageHome, 'workspaceStorage', workspace.storageId, 'state.vscdb'), ['history.entries']);
    const raw = db && db.get('history.entries');
    if (!raw) {
        return [];
    }
    let entries;
    try {
        entries = JSON.parse(raw);
    } catch {
        return [];
    }
    const inside = workspace.folder.toLowerCase().replace(/\\?$/, '\\');
    const out = [];
    for (const e of Array.isArray(entries) ? entries : []) {
        const res = e && e.editor && (e.editor.resource || (e.editor.resourceJSON && e.editor.resourceJSON.external));
        const file = uriToPath(res);
        if (!file || !file.toLowerCase().startsWith(inside) || NOT_TEXT.test(file) || out.some((o) => o.toLowerCase() === file.toLowerCase())) {
            continue;
        }
        try {
            if ((await ctx.fs.stat(file)).isFile()) {
                out.push(file);
            }
        } catch {
            // Deleted since.
        }
        if (out.length >= limit) {
            break;
        }
    }
    return out;
}

module.exports = { homes, recentWorkspaces, recentEditorFiles, uriToPath, FLAVOURS };
