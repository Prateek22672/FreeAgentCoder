import { describe, expect, it } from 'vitest';
import { Agent, errorCause, movesOn, progressCounter } from '../src/agent/agent';
import { PermissionPolicy } from '../src/agent/permissions';
import { ProviderError } from '../src/providers/errors';
import { AllProvidersFailedError, ContextTooLargeError, ModelRouter } from '../src/providers/router';
import { fileTools } from '../src/tools/index';
import { MemoryWorkspace } from '../src/workspace/memory';
import { call, collect, ScriptedProvider } from './helpers';

/**
 * Every stop names its cause (the quality plan, 7 Dec 2026): these stops reached the admin as "unknown", 523 times in
 * 30 days, because the agent ended them with no cause.
 */
function agentWith(script: ReturnType<typeof call>[], files: Record<string, string> = { '/src/app.ts': 'const a = 1;\n' }) {
  return new Agent({
    router: new ModelRouter([{ provider: new ScriptedProvider(script), model: 'm', contextWindow: 200_000 }]),
    workspace: new MemoryWorkspace(files),
    tools: fileTools(),
    systemPrompt: 'test',
    permissions: new PermissionPolicy('auto'),
  });
}

describe('why a task stopped', () => {
  it('names the same call made again and again', async () => {
    const events = await collect(agentWith(Array.from({ length: 6 }, () => call('read_file', { path: 'src/app.ts' }))).run('look'));
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'error', cause: 'repeat-call' });
  });

  it('names the same error coming back', async () => {
    const events = await collect(agentWith(Array.from({ length: 7 }, (_, i) => call('read_file', { path: `src/missing${i}.ts` }))).run('look'));
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'error', cause: 'same-error' });
  });

  it('names steps where every call failed, each a different way', async () => {
    const failing = (i: number) =>
      [
        call('read_file', { path: `src/missing${i}.ts` }),
        call('list_dir', { path: `nowhere${i}` }),
        call('edit_file', { path: `src/gone${i}.ts`, old_string: 'a', new_string: 'b' }),
      ][i % 3]!;
    const events = await collect(agentWith(Array.from({ length: 7 }, (_, i) => failing(i))).run('look'));
    expect(events.at(-1)).toMatchObject({ type: 'done', reason: 'error', cause: 'all-failing' });
  });

  it('names what a model call threw', () => {
    expect(errorCause(new AllProvidersFailedError([{ ref: 'gemini:flash', error: new ProviderError('busy', 'rate_limit') }]))).toBe('provider:all-failed');
    expect(errorCause(new AllProvidersFailedError([]))).toBe('provider:no-model');
    expect(errorCause(new ProviderError('quota', 'rate_limit'))).toBe('provider:rate-limit');
    expect(errorCause(new ContextTooLargeError(300_000, 128_000))).toBe('context-full');
    expect(errorCause(new TypeError('x is undefined'))).toBe('agent-error');
  });
});

describe('what counts as progress for the token limit', () => {
  it('counts a change, a generator that wrote files, and a check that passed', () => {
    expect(movesOn('write_file', {})).toBe(true);
    expect(movesOn('create_project', { summary: 'react' })).toBe(true);
    expect(movesOn('add_records', {})).toBe(true);
    expect(movesOn('check_page', { summary: 'no errors' })).toBe(true);
    expect(movesOn('test_app', {})).toBe(true);
    expect(movesOn('diagnose', { summary: 'no problems' })).toBe(true);
  });

  it('does not count reading, a failed call, a check that found problems, or a diagnose with nothing new', () => {
    expect(movesOn('read_file', {})).toBe(false);
    expect(movesOn('write_file', { isError: true })).toBe(false);
    expect(movesOn('check_page', { isError: true })).toBe(false);
    expect(movesOn('diagnose', { summary: '3 problems' })).toBe(false);
    expect(movesOn('diagnose', { summary: 'unchanged: no problems' })).toBe(false);
  });

  it('counts a passing check once a page until something changes (the pet salon re-checked one page between reads)', () => {
    const moved = progressCounter();
    const check = (url: string) => ({ name: 'check_page', args: { url } });
    expect(moved(check('http://localhost:5173/appointments'), { summary: 'no errors' })).toBe(true);
    expect(moved(check('http://localhost:5173/appointments/'), { summary: 'no errors' })).toBe(false);
    expect(moved(check('http://localhost:5173/services'), { summary: 'no errors' })).toBe(true);
    expect(moved({ name: 'read_file', args: { path: 'src/a.ts' } }, {})).toBe(false);
    expect(moved(check('http://localhost:5173/appointments'), { summary: 'no errors' })).toBe(false);
    expect(moved({ name: 'edit_file', args: { path: 'src/a.ts' } }, {})).toBe(true);
    expect(moved(check('http://localhost:5173/appointments'), { summary: 'no errors' })).toBe(true);
    expect(moved({ name: 'diagnose', args: {} }, { summary: 'no problems' })).toBe(true);
    expect(moved({ name: 'diagnose', args: {} }, { summary: 'no problems' })).toBe(false);
  });
});
