import type { Checkpointer, FileTracker } from '../tools/types';
import type { Workspace } from '../workspace/types';

/** Remembers when the agent last read each file (read-before-write guard). */
export class FileReadTracker implements FileTracker {
  private reads = new Map<string, number>();
  private moved = new Map<string, number>();

  markLinesFresh(absPath: string): void {
    this.moved.set(absPath, Infinity);
  }

  markLinesMoved(absPath: string, fromLine: number): void {
    this.moved.set(absPath, Math.min(this.moved.get(absPath) ?? Infinity, fromLine));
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
