/**
 * Where a task that did not finish stands, in plain words and from facts only: its plan (what is done, the step it was
 * on, what never started) and the last check that failed and has not passed since. A tester's upgrade (22 Nov) ended
 * nine times on "Paused after 1M tokens. Nothing is lost." and a list of checks, and once on "Stopped", never saying
 * what was done or what was still broken. No model writes this, so it costs nothing and cannot be made up.
 */

/** The tools whose failure says the work does not work yet (a failed edit or read is only a step that is retried). */
export const CHECKING_TOOLS = new Set(['run_command', 'check_page', 'diagnose', 'get_problems', 'browser', 'test_app']);

/** A failed check in one plain line: the reason when the page check found one, else the first line that says something. */
export function problemLine(content: string): string {
  const text = content.replace(/\r/g, '');
  const reason = /The reason: ([^\n]+?)(?:\. Fix that code|\n|$)/.exec(text)?.[1];
  const threw = /Your script threw: ([^\n]+)/.exec(text)?.[1];
  const first = text
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line && !/^(?:Loaded |Title: |Text on the page|Exit code|\$ |>|DIAGNOSE )/.test(line));
  const said = reason ?? threw ?? first ?? text.trim();
  return said.length > 220 ? `${said.slice(0, 217)}…` : said;
}

export interface Standing {
  done: number;
  total: number;
  doing?: string;
  left: string[];
  problem?: string;
}

/** Where the note for the next session lives: the dot-agents memory folder every agent reads. */
export const MEMORY_NOTE = '.agents/memory/where-it-stands.md';

const STOPPED: Record<string, string> = { budget: 'paused at the token limit', max_steps: 'paused at the step limit', aborted: 'stopped by you', error: 'stopped on an error' };

/**
 * The note a new chat starts from when the last task did not finish (the dot-agents convention, the owner's find, 22 Nov):
 * the task, when and why it stopped, and where it stands. Removed when a task finishes, so it never tells of old work.
 */
export function memoryNote(standing: Standing, task: string, reason: string, at: Date): string {
  const lines = [
    '# Where the last task stands',
    '',
    '<!-- Written by FreeAgentCoder when a task stopped before it was finished; removed when a task finishes. -->',
    '',
    `Task: ${task.replace(/\s+/g, ' ').trim().slice(0, 300)}`,
    `Stopped: ${at.toISOString().slice(0, 16).replace('T', ' ')} UTC, ${STOPPED[reason] ?? reason}.`,
    '',
    ...(standing.total ? [`- Done: ${standing.done} of ${standing.total} steps of the plan.`] : []),
    ...(standing.doing ? [`- It was on: ${standing.doing}`] : []),
    ...(standing.left.length ? [`- Not started yet: ${standing.left.join('; ')}`] : []),
    ...(standing.problem ? [`- Still not working: ${standing.problem}`] : []),
    '',
    'Pick up from the step it was on; do not redo what is done.',
  ];
  return `${lines.join('\n')}\n`;
}

/** For spreading into the end message: the standing, or nothing. */
export const withStanding = (standing: Standing | undefined): { standing?: Standing } => (standing ? { standing } : {});

/** The task's standing, or undefined when there is no plan and no failed check to speak of. */
export function standingOf(todos: readonly { content: string; status: string }[], problem?: string): Standing | undefined {
  if (!todos.length && !problem) {
    return undefined;
  }
  return {
    done: todos.filter((t) => t.status === 'completed').length,
    total: todos.length,
    doing: todos.find((t) => t.status === 'in_progress')?.content,
    left: todos.filter((t) => t.status === 'pending').map((t) => t.content).slice(0, 4),
    ...(problem ? { problem } : {}),
  };
}
