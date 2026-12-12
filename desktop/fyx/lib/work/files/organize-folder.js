'use strict';

/**
 * "organise my Downloads", "clean up my Desktop", "downloads saaf karo": loose files in the folder go into folders by
 * type and by what they are (Invoices, Resumes, Certificates by name or by what they say inside). Left where they are:
 * files still downloading, changed in the last 2 minutes, open in another app, shortcuts, system files, and folders.
 * Nothing is deleted; every move can be undone.
 */

const nodePath = require('path');
const { base, words, hasWord, leaveAlone, plural, isInside } = require('./common');
const { nameIs, guessKind } = require('./kinds');
const { textOf } = require('./text');
const { resolveFolder, runPlan, onlineOnly } = require('./apply');

const BY_EXT = {
    Images: ['.jpg', '.jpeg', '.jfif', '.png', '.gif', '.webp', '.heic', '.heif', '.bmp', '.tif', '.tiff', '.svg', '.ico', '.avif', '.raw', '.cr2', '.nef', '.arw', '.dng'],
    Videos: ['.mp4', '.mkv', '.mov', '.avi', '.wmv', '.webm', '.flv', '.m4v', '.3gp', '.mpeg', '.mpg'],
    Music: ['.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a', '.wma', '.opus', '.aiff', '.mid', '.midi'],
    Archives: ['.zip', '.rar', '.7z', '.tar', '.gz', '.tgz', '.bz2', '.xz', '.iso', '.cab'],
    Installers: ['.exe', '.msi', '.msix', '.msixbundle', '.appx', '.appxbundle', '.dmg', '.pkg', '.deb', '.rpm', '.apk', '.vsix'],
    Code: ['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.ipynb', '.java', '.c', '.cpp', '.h', '.hpp', '.cs', '.go', '.rs', '.rb', '.php', '.css', '.scss', '.sql', '.sh', '.ps1', '.bat', '.cmd', '.kt', '.swift', '.dart', '.vue', '.yml', '.yaml', '.toml', '.xml', '.json'],
    Spreadsheets: ['.xlsx', '.xls', '.xlsm', '.csv', '.ods', '.tsv', '.numbers'],
    Presentations: ['.pptx', '.ppt', '.odp', '.key', '.pps', '.ppsx'],
    Documents: ['.pdf', '.doc', '.docx', '.odt', '.rtf', '.txt', '.md', '.epub', '.pages', '.tex', '.html', '.htm'],
};
const EXT_TO = new Map(Object.entries(BY_EXT).flatMap(([cat, exts]) => exts.map((e) => [e, cat])));
const KIND_FOLDER = { invoice: 'Invoices', resume: 'Resumes', certificate: 'Certificates' };
const CONTENT_EXTS = new Set(['.pdf', '.docx', '.txt', '.rtf', '.md']);
const NAME_EXTS = new Set(['.pdf', '.docx', '.doc', '.odt', '.rtf', '.txt', '.jpg', '.jpeg', '.png', '.heic', '.webp']);

const VERBS = ['organise', 'organize', 'organse', 'orgnaise', 'orgainse', 'sort', 'tidy', 'clean up', 'cleanup', 'clean', 'declutter', 'arrange', 'saaf', 'saf', 'safai', 'clear up', 'sort out', 'set kar', 'theek kar', 'manage', 'categorise', 'categorize', 'group'];

function match(text) {
    const ws = words(text);
    const joined = ` ${ws.join(' ')} `;
    if (!hasWord(ws, VERBS)) {
        return null;
    }
    // Other skills own these.
    if (/\b(duplicates?|dupes|rename|backup|back up|whenever|automatically|every time|jab bhi|by date|by month|by year|compare)\b/.test(joined)) {
        return null;
    }
    if (/\b(invoices?|bills?|receipts?|certificates?|photos?|pictures by|pics|tickets?|travel)\b/.test(joined) && !/\b(downloads?|desktop|folder)\b/.test(joined)) {
        return null;
    }
    const pathGiven = /[A-Za-z]:[\\/]/.test(text);
    const folder = /\b(downloads?|downlods|downlaods|dowloads|donwloads|desktop|desktp|dekstop|documents|my documents|folder)\b/.test(joined) || hasWord(ws, ['downloads', 'desktop']) || pathGiven;
    if (!folder) {
        return null;
    }
    return { score: 0.88, params: { text: String(text) } };
}

/** Which folder a loose file belongs in, and how that was decided. */
async function sortOne(file, ext, ctx, budget, online) {
    const name = nodePath.basename(file);
    if (NAME_EXTS.has(ext)) {
        for (const kind of ['invoice', 'resume', 'certificate']) {
            if (nameIs(kind, name)) {
                return { folder: KIND_FOLDER[kind], how: 'its name' };
            }
        }
    }
    if (CONTENT_EXTS.has(ext) && Date.now() < budget && !online.has(file.toLowerCase())) {
        const t = await textOf(file, ctx);
        if (t.text) {
            const kind = guessKind(name, t.text);
            if (KIND_FOLDER[kind]) {
                return { folder: KIND_FOLDER[kind], how: 'what it says inside' };
            }
            if (t.kind === 'pdf' && ext !== '.pdf') {
                return { folder: 'Documents', how: 'it is really a PDF' };
            }
        }
    }
    const byType = EXT_TO.get(ext);
    return { folder: byType || 'Other', how: byType ? 'its type' : 'no type matched' };
}

async function plan(params, ctx) {
    const c = base(ctx);
    const where = await resolveFolder(params.text || '', c, { fallback: undefined });
    if (where.ask) {
        return { summary: 'Which folder do you mean?', details: where.ask, changes: [], needsOk: false, output: { kind: 'files', items: where.ask.map((p) => ({ path: p, why: 'a folder with that name' })) } };
    }
    if (!where.path) {
        return { summary: where.missing ? `I could not find a folder called "${where.missing}".` : 'Which folder should I tidy? Say Downloads, Desktop, or a folder name.', details: [], changes: [], needsOk: false };
    }
    const folder = where.path;
    if (folder === c.home || folder === nodePath.parse(folder).root) {
        return { summary: `I will not reshuffle ${folder} itself; name a folder inside it.`, details: [], changes: [], needsOk: false };
    }
    let entries;
    try {
        entries = await c.fs.readdir(folder, { withFileTypes: true });
    } catch (error) {
        return { summary: `I could not open ${where.label}.`, details: [String(error.code || error.message)], changes: [], needsOk: false };
    }
    const files = entries.filter((e) => e.isFile()).map((e) => nodePath.join(folder, e.name));
    const online = await onlineOnly(files, c);
    const budget = Date.now() + 15000;
    const skipped = new Map();
    const moves = [];
    for (const file of files) {
        let st;
        try {
            st = await c.fs.stat(file);
        } catch {
            continue;
        }
        const why = await leaveAlone(file, st, c);
        if (why) {
            skipped.set(why, (skipped.get(why) || 0) + 1);
            continue;
        }
        const ext = nodePath.extname(file).toLowerCase();
        const sorted = await sortOne(file, ext, c, budget, online);
        moves.push({ file, ...sorted });
    }
    const folders = [...new Set(moves.map((m) => m.folder))].sort();
    const changes = [
        ...folders.map((f) => ({ op: 'mkdir', path: nodePath.join(folder, f) })),
        ...moves.map((m) => ({ op: 'move', from: m.file, to: nodePath.join(folder, m.folder, nodePath.basename(m.file)) })),
    ];
    // The biggest folders get a line each; the rest share one, so what was left alone always fits in 8 lines.
    const perFolder = folders
        .map((f) => {
            const these = moves.filter((m) => m.folder === f);
            const inside = these.filter((m) => m.how === 'what it says inside').length;
            return { n: these.length, line: `${f}: ${these.length}${inside ? ` (${inside} by what ${inside === 1 ? 'it says' : 'they say'} inside)` : ''}` };
        })
        .sort((a, b) => b.n - a.n);
    const details = perFolder.length > 5 ? [...perFolder.slice(0, 4).map((x) => x.line), `Also: ${perFolder.slice(4).map((x) => x.line).join(', ')}`] : perFolder.map((x) => x.line);
    if (skipped.size) {
        details.push(`Left alone: ${[...skipped].map(([why, n]) => `${n} ${why}`).join(', ')}`);
    }
    const leftFolders = entries.filter((e) => e.isDirectory()).length;
    if (leftFolders) {
        details.push(`Folders already there stay as they are (${leftFolders}).`);
    }
    return {
        summary: moves.length ? `Move ${plural(moves.length, 'file')} in ${where.label} into ${plural(folders.length, 'folder')}` : `${where.label} has no loose files to sort.`,
        details: details.slice(0, 8),
        changes,
        needsOk: moves.length > 0,
        output: { kind: 'table', columns: ['File', 'Goes to', 'Because of'], rows: moves.map((m) => [nodePath.basename(m.file), m.folder, m.how]) },
        folder,
    };
}

async function run(planned, ctx) {
    return runPlan(planned, ctx, { verb: 'Moved', noun: 'file' });
}

module.exports = {
    id: 'organize-folder',
    category: 2,
    title: 'Tidy a folder',
    examples: ['organise my Downloads', 'clean up my Desktop', 'downloads saaf karo', 'sort my downloads folder'],
    match,
    plan,
    run,
    _sortOne: sortOne,
    _isInside: isInside,
};
