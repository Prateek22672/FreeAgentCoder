import type { ModelRouter } from '../providers/router';
import { globTool, grepTool, listDirTool, readFileTool } from '../tools';
import type { Tool, ToolContext, ToolResult } from '../tools/types';
import { Agent } from './agent';

/**
 * The explore helper (0.6.9 plan, section 3A): a broad question about the code ("where is sign-in handled?", "which
 * files call the tasks API?") answered by a separate, read-only helper on a fast model, which reads and searches for a
 * few steps and hands back a short summary with paths and line numbers. The task's own context gets the summary, not
 * the dozen files it took: in the 3.09M-token task, 70 of 151 steps were reads, and every read stayed in the history
 * every later step resent.
 *
 * Read-only by construction: its only tools read and search. It shares nothing with the task but the question.
 */

const STEPS = 8;
const TOKENS = 120_000;
const SUMMARY_CHARS = 2_500;

const SYSTEM = [
  'You find things out about a codebase for another agent, and change nothing.',
  'Search with grep and glob, read only the lines that matter, and stop as soon as you can answer.',
  'Answer in at most 12 short lines: the answer first, then the files that show it as path:line with a few words each.',
  'Say plainly what you could not find. Never guess a path or a line.',
].join('\n');

export interface ExploreArgs {
  question: string;
}

/** The tool; `router` gives a fast model's router for each question, or undefined when none is ready. */
export function exploreTool(router: () => Promise<ModelRouter | undefined>): Tool<ExploreArgs> {
  return {
    name: 'explore',
    kind: 'read',
    description:
      'Ask a fast read-only helper a broad question about this codebase ("where is sign-in handled?", "which files call /api/tasks?", "how does the cart total get computed?"). It searches and reads on its own, up to 8 steps, and returns a short answer with path:line references, without filling your context with every file it read. Use it before reading many files to find something; read a file yourself when you already know which one.',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'One clear question about the code, with names to look for if you know them.' },
      },
      required: ['question'],
    },
    label: (args) => `Explore: ${String(args.question ?? '').slice(0, 80)}`,
    async prepare(args, ctx) {
      const question = String(args.question ?? '').trim();
      if (!question) {
        return { content: 'Ask one question about the code.', isError: true };
      }
      return { run: () => explore(question, ctx, router) };
    },
  };
}

async function explore(question: string, ctx: ToolContext, router: () => Promise<ModelRouter | undefined>): Promise<ToolResult> {
  const fast = await router().catch(() => undefined);
  if (!fast) {
    return {
      content: 'The explore helper has no fast model right now: use grep, glob and read_file yourself.',
      isError: true,
      summary: 'no fast model',
    };
  }
  const helper = new Agent({
    router: fast,
    workspace: ctx.workspace,
    tools: exploreTools(),
    systemPrompt: SYSTEM,
    maxSteps: STEPS,
    maxTurnTokens: TOKENS,
  });
  let answer = '';
  let steps = 0;
  let tokens = 0;
  for await (const event of helper.run(question, { signal: ctx.signal })) {
    if (event.type === 'assistant' && event.message.content.trim()) {
      answer = event.message.content.trim();
    } else if (event.type === 'usage') {
      tokens = event.total.inputTokens + event.total.outputTokens;
    } else if (event.type === 'done') {
      steps = event.steps;
    }
  }
  if (!answer) {
    return {
      content: 'The explore helper found no answer in its steps: search with grep or read the likely file yourself.',
      isError: true,
      summary: `${steps} steps, no answer`,
    };
  }
  const short = answer.length > SUMMARY_CHARS ? `${answer.slice(0, SUMMARY_CHARS).replace(/\s+\S*$/, '')}…` : answer;
  return { content: short, summary: `${steps} step${steps === 1 ? '' : 's'}, ${Math.round(tokens / 1000)}K tokens on a fast model` };
}

/** Reading and searching only. */
export function exploreTools(): Tool[] {
  return [readFileTool, listDirTool, globTool, grepTool] as Tool[];
}
