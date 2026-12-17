import type { Checkpointer, FileTracker } from '../tools/types';
import type { Workspace } from '../workspace/types';

/** Remembers when the agent last read each file (read-before-write guard). */
export class FileReadTracker implements FileTracker {
  private reads = new Map<string, number>();
  private moved = new Map<string, number>();
  /** Files whose content is in the system prompt (a starter's files): always in view. */
  private trusted = new Set<string>();
  /** Finished files as a tool wrote them, so an unchanged one can be told apart. */
  private tested = new Map<string, string>();

  markTested(absPath: string, content: string): void {
    this.tested.set(absPath, content.replace(/\r\n/g, '\n'));
  }

  isTested(absPath: string, content: string): boolean {
    return this.tested.get(absPath) === content.replace(/\r\n/g, '\n');
  }

  /** Files already answered with their outline. */
  private outlined = new Set<string>();

  outlineOnce(absPath: string): boolean {
    if (this.outlined.has(absPath)) return false;
    this.outlined.add(absPath);
    return true;
  }

  markTrusted(absPath: string): void {
    this.trusted.add(absPath);
  }

  /**
   * Forgets every file the model can no longer see: not read, edited or written in the messages still in context, and
   * not in the system prompt. Folding earlier turns away kept their read marks, so the edit tool took edits written
   * from memory of a file that was no longer in front of the model; 14 of them missed in four full-stack runs.
   * Returns the files forgotten.
   */
  keepOnly(inView: ReadonlySet<string>): string[] {
    const gone = [...this.reads.keys()].filter((p) => !inView.has(p) && !this.trusted.has(p));
    for (const p of gone) {
      this.reads.delete(p);
      this.moved.delete(p);
      this.shifts.delete(p);
    }
    return gone;
  }

  /**
   * Each edit since the last read that added or removed lines, in order: old lines `from`-`to` (as numbered after the
   * edits before it) became `to - from + 1 + delta` lines. undefined in the list: a change whose shift is not known.
   */
  private shifts = new Map<string, ({ from: number; to: number; delta: number } | undefined)[]>();

  markLinesFresh(absPath: string): void {
    this.moved.set(absPath, Infinity);
    this.shifts.delete(absPath);
  }

  markLinesMoved(absPath: string, fromLine: number): void {
    this.moved.set(absPath, Math.min(this.moved.get(absPath) ?? Infinity, fromLine));
    this.shifts.set(absPath, [...(this.shifts.get(absPath) ?? []), undefined]);
  }

  markLinesShifted(absPath: string, from: number, to: number, delta: number): void {
    if (delta === 0) return;
    this.moved.set(absPath, Math.min(this.moved.get(absPath) ?? Infinity, from));
    this.shifts.set(absPath, [...(this.shifts.get(absPath) ?? []), { from, to, delta }]);
  }

  /**
   * Where a line numbered at the last read is now, through the edits since: lines below an edit move by what it added
   * or removed. undefined when a change in between is not known exactly or rewrote that very line. On 21 Nov three
   * line-numbered edits were refused only because an earlier edit had added lines above them.
   */
  mapLine(absPath: string, line: number): number | undefined {
    let at = line;
    for (const shift of this.shifts.get(absPath) ?? []) {
      if (!shift) return undefined;
      if (at > shift.to) at += shift.delta;
      else if (at >= shift.from) return undefined;
    }
    return at;
  }

  linesMovedFrom(absPath: string): number | undefined {
    return this.moved.get(absPath);
  }

  markRead(absPath: string, mtimeMs: number): void {
    this.reads.set(absPath, mtimeMs);
  }

  readMtime(absPath: string): number | undefined {
    return this.reads.get(absPath);
  }

  clear(): void {
    this.reads.clear();
    this.moved.clear();
    this.shifts.clear();
    this.trusted.clear();
  }
}

export interface UndoResult {
  restored: string[];
  deleted: string[];
}

type Before = string | null | { restore: () => Promise<void> };

/**
 * Snapshots each file before its first change in a turn, so /undo can put
 * the project back exactly as it was before the agent's last turn: file edits,
 * and files or folders a plain delete moved to the trash. (Other commands the
 * agent ran can't be undone.)
 */
export class CheckpointStore implements Checkpointer {
  /** Per turn, each path's state before its first change: its text, null (it did not exist), or how to bring it back. */
  private stack: Map<string, Before>[] = [];
  private current: Map<string, Before> | null = null;

  beginTurn(): void {
    this.current = new Map();
  }

  record(absPath: string, before: string | null): void {
    this.keep(absPath, before);
  }

  /** A file or folder a delete moved out of the way: undo calls `restore`, which puts it back as it was. */
  recordRemoval(absPath: string, restore: () => Promise<void>): void {
    this.keep(absPath, { restore });
  }

  before(absPath: string): string | null | undefined {
    const was = this.current?.get(absPath);
    return typeof was === 'object' && was !== null ? undefined : was;
  }

  private keep(absPath: string, before: Before): void {
    if (!this.current) this.beginTurn();
    const turn = this.current!;
    if (turn.has(absPath)) return;
    turn.set(absPath, before);
    if (this.stack[this.stack.length - 1] !== turn) this.stack.push(turn);
  }

  get canUndo(): boolean {
    return this.stack.length > 0;
  }

  async undo(ws: Workspace): Promise<UndoResult | null> {
    const turn = this.stack.pop();
    if (!turn) return null;
    if (this.current === turn) this.current = null;
    const result: UndoResult = { restored: [], deleted: [] };
    for (const [path, before] of turn) {
      if (before === null) {
        await ws.deleteFile(path);
        result.deleted.push(path);
      } else if (typeof before === 'object') {
        await before.restore();
        result.restored.push(path);
      } else {
        await ws.writeFile(path, before);
        result.restored.push(path);
      }
    }
    return result;
  }
}
