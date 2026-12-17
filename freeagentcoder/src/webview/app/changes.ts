/**
 * The files a task has changed so far, kept while it works (the redesign brief, 17 Dec: the list of changes came only
 * at the end). Built from what each edit already reports (toolEnd: its path, lines added and removed, and the diff of
 * the file since the task first touched it), so nothing new is asked of the extension. One row a file, in the order
 * they were first changed; the list at the end of the task stays the full account (files a setup wrote, deletions, the
 * net lines).
 */

export interface LiveChange {
    path: string;
    /** The task made this file. */
    created: boolean;
    /** Lines added and removed, edit by edit. */
    added: number;
    removed: number;
    edits: number;
    /** Opens the file's whole change in this task so far (session.ts keeps one diff a file a task). */
    diffId: string;
}

export class ChangeTally {
    readonly rows: LiveChange[] = [];

    /** One more edit: counted on its file's row, or a new row at the end. */
    add(edit: { path: string; created: boolean; added: number; removed: number }, diffId: string): LiveChange {
        let row = this.rows.find((r) => r.path === edit.path);
        if (!row) {
            row = { path: edit.path, created: edit.created, added: 0, removed: 0, edits: 0, diffId };
            this.rows.push(row);
        }
        row.added += Math.max(0, edit.added);
        row.removed += Math.max(0, edit.removed);
        row.edits++;
        row.diffId = diffId;
        return row;
    }

    get added(): number {
        return this.rows.reduce((n, r) => n + r.added, 0);
    }

    get removed(): number {
        return this.rows.reduce((n, r) => n + r.removed, 0);
    }

    /** "1 file changed so far", "3 files changed so far · 1 new". */
    get title(): string {
        const count = this.rows.length;
        const made = this.rows.filter((r) => r.created).length;
        return `${count} file${count === 1 ? '' : 's'} changed so far${made && made < count ? ` · ${made} new` : ''}`;
    }
}
