import { describe, expect, it } from 'vitest';
import { microCompact } from '../src/agent/context';
import type { AssistantMessage, Message } from '../src/types';

const plan = (done: number) =>
  Array.from({ length: 8 }, (_, i) => ({ content: `Step ${i + 1}: build part ${i + 1} of the travel-packing app with its routes and screens`, status: i < done ? 'completed' : i === done ? 'in_progress' : 'pending' }));

/** One step of a task: the model calls tools, and each call gets its answer. */
function step(id: string, calls: { name: string; args: Record<string, unknown> }[]): Message[] {
  return [
    { role: 'assistant', content: '', toolCalls: calls.map((call, i) => ({ id: `${id}${i}`, ...call })), echo: { provider: 'gemini', model: 'gemini-3.8-flash', data: { signature: id } } } as AssistantMessage,
    ...calls.map((call, i): Message => ({ role: 'tool', toolCallId: `${id}${i}`, name: call.name, content: 'ok' })),
  ];
}

const todos = (m: Message | undefined) => (m as AssistantMessage).toolCalls![0]!.args.todos;

describe('micro-compaction of plans', () => {
  it('keeps the newest plan and the two latest steps whole, and turns older plans into a note', () => {
    const messages: Message[] = [
      { role: 'user', content: 'Build a travel-packing app' },
      ...step('a', [{ name: 'todo_write', args: { todos: plan(0) } }]),
      ...step('b', [{ name: 'todo_write', args: { todos: plan(1) } }]),
      ...step('c', [{ name: 'todo_write', args: { todos: plan(2) } }]),
      ...step('d', [{ name: 'read_file', args: { path: 'a.ts' } }]),
      ...step('e', [{ name: 'read_file', args: { path: 'b.ts' } }]),
    ];
    const saved = microCompact(messages);
    expect(saved).toBeGreaterThan(200);
    expect(todos(messages[1])).toMatch(/^\[an earlier version of the plan/);
    expect(todos(messages[3])).toMatch(/^\[an earlier version of the plan/);
    expect(todos(messages[5])).toEqual(plan(2));
    expect((messages[5] as AssistantMessage).echo).toBeDefined();
  });

  it('never touches a plan in the two latest steps, even when a newer plan follows it', () => {
    const messages: Message[] = [
      { role: 'user', content: 'Build it' },
      ...step('a', [{ name: 'todo_write', args: { todos: plan(0) } }]),
      ...step('b', [{ name: 'todo_write', args: { todos: plan(1) } }]),
    ];
    microCompact(messages);
    expect(todos(messages[1])).toEqual(plan(0));
    expect(todos(messages[3])).toEqual(plan(1));
  });

  it('keeps the later of two plans written in one step', () => {
    const messages: Message[] = [
      { role: 'user', content: 'Build it' },
      ...step('a', [
        { name: 'todo_write', args: { todos: plan(0) } },
        { name: 'todo_write', args: { todos: plan(1) } },
      ]),
      ...step('b', [{ name: 'read_file', args: { path: 'a.ts' } }]),
      ...step('c', [{ name: 'read_file', args: { path: 'b.ts' } }]),
    ];
    microCompact(messages);
    const calls = (messages[1] as AssistantMessage).toolCalls!;
    expect(calls[0]!.args.todos).toMatch(/^\[an earlier version/);
    expect(calls[1]!.args.todos).toEqual(plan(1));
  });
});
