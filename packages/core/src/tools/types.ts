import type { JsonSchema, Todo, ToolSchema } from '../types';
import type { Workspace } from '../workspace/types';

/** Drives permission decisions: reads are free, writes/exec/network may need approval. */
export type ToolKind = 'read' | 'write' | 'exec' | 'network' | 'meta';

/** Structured result for UIs (the model only ever sees `content`). */
export type ToolDisplay =
  | { type: 'diff'; path: string; before: string; after: string; created: boolean }
  | {
      type: 'command';
      command: string;
      output: string;
      exitCode: number | null;
      timedOut?: boolean;
      background?: boolean;
    }
  | { type: 'todos'; todos: Todo[] }
  | { type: 'text'; text: string };

export interface ToolResult {
  /** What the model sees. */
  content: string;
  isError?: boolean;
  /** One short line for UIs, e.g. "42 lines" or "exit 0". */
  summary?: string;
  display?: ToolDisplay;
  /** Files or folders this call deleted undoably, relative to the project root. */
  deleted?: string[];
  /**
   * Files a tool wrote without a diff display (add_resource, create_project), as the project shows them: listed with
   * the task's changes, so the end card and its summary count them (the 9 Nov audit found them missing).
   */
  written?: WrittenFile[];
  /** Checks this call ran itself that passed (create_project's build and tests): they count as run for the task. */
  ran?: string[];
  /** A finished app written from tested files: there is nothing in it left to look over. */
  finished?: boolean;
}

export interface WrittenFile {
  path: string;
  /** null: the file is new. */
  before: string | null;
  after: string;
}

export interface FileTracker {
  markRead(absPath: string, mtimeMs: number): void;
  /** mtime recorded at the last read/write, or undefined if never read. */
  readMtime(absPath: string): number | undefined;
  /** Line numbers are trustworthy again (the file was read or rewritten whole). */
  markLinesFresh(absPath: string): void;
  /** An edit added or removed lines starting at `fromLine`: numbers from there on have moved. */
  markLinesMoved(absPath: string, fromLine: number): void;
  /** The first line whose number may have moved since the last read (Infinity: none), or undefined if never read. */
  linesMovedFrom(absPath: string): number | undefined;
  /** An edit replaced lines `from`-`to` and added `delta` lines (negative: removed), so later lines moved by it. */
  markLinesShifted?(absPath: string, from: number, to: number, delta: number): void;
  /** Where a line numbered at the last read is now, or undefined when that is not known for sure. */
  mapLine?(absPath: string, line: number): number | undefined;
  /** A finished, tested file a tool wrote: read whole while unchanged, it answers with an outline (tools/outline.ts). */
  markTested?(absPath: string, content: string): void;
  isTested?(absPath: string, content: string): boolean;
  /** True the first time a file is answered with its outline; asked for whole again, it is given whole. */
  outlineOnce?(absPath: string): boolean;
}

export interface Checkpointer {
  /** Remember a file's content before the first change in this turn (null = file did not exist). */
  record(absPath: string, before: string | null): void;
  /** A file or folder a delete moved aside: undo calls `restore`. */
  recordRemoval?(absPath: string, restore: () => Promise<void>): void;
  /** What a file was before this turn's first change to it (null: it did not exist), or undefined when it is unchanged. */
  before?(absPath: string): string | null | undefined;
}

export interface ToolContext {
  workspace: Workspace;
  signal: AbortSignal;
  files: FileTracker;
  checkpoints: Checkpointer;
  todos: { get(): Todo[]; set(todos: Todo[]): void };
  /** Live output from long-running tools (command stdout/stderr). */
  onOutput?: (chunk: string) => void;
  /** Refuses a write by returning why (see AgentOptions.guardWrite). */
  guardWrite?: (absPath: string, content: string) => string | undefined;
  /** Refuses a command by returning why (see AgentOptions.guardCommand). */
  guardCommand?: (command: string) => string | undefined;
  /** Refuses a read by returning why (see AgentOptions.guardRead). */
  guardRead?: (absPath: string) => string | undefined;
  /** The task's request in the person's own words (see AgentOptions.request). */
  request?: string;
  /** Everything the person has said in this chat, attachments included (see AgentOptions.said). */
  said?: string;
  /** The tools this turn offers, so one tool can point to another that does the job better. */
  offered?: ReadonlySet<string>;
  /** What the latest failed check printed (a build or type error), so a read can go to the lines it names. */
  lastFailure?: string;
}

export interface PreparedCall {
  /** Shown when asking the user for approval, e.g. the exact diff. */
  preview?: ToolDisplay;
  run(): Promise<ToolResult>;
}

export interface Tool<A = any> {
  name: string;
  description: string;
  parameters: JsonSchema;
  kind: ToolKind | ((args: A) => ToolKind);
  /** Fix up common argument mistakes before validation (optional). */
  normalize?(args: Record<string, unknown>): Record<string, unknown>;
  /** Short label for UIs: "Read src/app.ts", "$ npm test". */
  label(args: A, ws: Workspace): string;
  /** Absolute paths the call touches, for outside-the-project checks. */
  paths?(args: A, ws: Workspace): string[];
  /**
   * The longest a call may run: past it the agent stops waiting, aborts the call's signal and tells the model. For tools
   * with no time limit of their own that can hang on something outside (a browser whose helper never exits).
   */
  maxRunMs?: number;
  /** The shell command (exec tools), for permission rules. */
  command?(args: A): string | undefined;
  /** The URL (network tools), for permission rules. */
  url?(args: A): string | undefined;
  /** Why this call needs the person's yes every time, whatever the mode (making a repository public), or undefined. */
  confirm?(args: A): string | undefined;
  /**
   * Validate and plan the call. Returning a ToolResult ends the call right
   * away (usually an error, so the user is never asked to approve a broken
   * edit); returning a PreparedCall runs it once permission is granted.
   */
  prepare(args: A, ctx: ToolContext): Promise<PreparedCall | ToolResult>;
}

export function isPrepared(x: PreparedCall | ToolResult): x is PreparedCall {
  return typeof (x as PreparedCall).run === 'function';
}

export function toolError(content: string): ToolResult {
  return { content, isError: true, summary: firstLine(content) };
}

export function firstLine(text: string, max = 120): string {
  const line = text.split('\n', 1)[0] ?? '';
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

export function kindOf(tool: Tool, args: unknown): ToolKind {
  return typeof tool.kind === 'function' ? tool.kind(args) : tool.kind;
}

export function toSchema(tool: Tool): ToolSchema {
  return { name: tool.name, description: tool.description, parameters: tool.parameters };
}
