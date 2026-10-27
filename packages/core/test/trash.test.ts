import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { PermissionPolicy } from '../src/agent/permissions';
import { CheckpointStore, FileReadTracker } from '../src/agent/state';
import { LocalWorkspace } from '../src/node/local-workspace';
import { detectShell, ProcessRegistry, runCommandTool } from '../src/node/shell';
import { plainDelete } from '../src/node/trash';
import { isPrepared, type ToolContext, type ToolResult } from '../src/tools/types';

const dir = mkdtempSync(path.join(tmpdir(), 'fac-trash-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const ws = new LocalWorkspace(dir);

describe('a plain delete', () => {
  it('is a delete of named files or folders in the project, in any of the shells', () => {
    expect(plainDelete('rm -f packlight.zip')).toEqual(['packlight.zip']);
    expect(plainDelete('rm -rf node_modules dist')).toEqual(['node_modules', 'dist']);
    expect(plainDelete('rm -rf "old build/out"')).toEqual(['old build/out']);
    expect(plainDelete('del /q packlight.zip')).toEqual(['packlight.zip']);
    expect(plainDelete('rmdir /s /q dist')).toEqual(['dist']);
    expect(plainDelete('Remove-Item -Recurse -Force .\\dist')).toEqual(['.\\dist']);
  });

  it('leaves everything else to the shell and its approval', () => {
    for (const command of ['rm -rf .', 'rm -rf ..', 'rm -rf ../other', 'rm -rf /', 'rm -rf C:/Users/x', 'rm -rf .git', 'rm -f *.log', 'rm -f a.zip && npm run build', 'rm -f $FILE', 'rm', 'git rm a.ts', 'npm rm lodash']) {
      expect(plainDelete(command)).toBeUndefined();
    }
  });
});

describe('deleting undoably through run_command', () => {
  const checkpoints = new CheckpointStore();
  const ctx: ToolContext = { workspace: ws, signal: new AbortController().signal, files: new FileReadTracker(), checkpoints, todos: { get: () => [], set: () => {} } };
  const tool = runCommandTool(detectShell(), new ProcessRegistry());
  const run = async (command: string): Promise<ToolResult> => {
    const prepared = await tool.prepare({ command }, ctx);
    return isPrepared(prepared) ? prepared.run() : prepared;
  };

  it('needs no approval outside "ask" mode, as a file change, not a risky command', () => {
    const args = { command: 'rm -f packlight.zip' };
    const kind = typeof tool.kind === 'function' ? tool.kind(args) : tool.kind;
    expect(kind).toBe('write');
    expect(tool.command!(args)).toBeUndefined();
    expect(new PermissionPolicy('auto').evaluate({ kind, command: tool.command!(args), outsideProject: false })).toEqual({ action: 'allow' });
    expect(new PermissionPolicy('auto-edit').evaluate({ kind, command: tool.command!(args), outsideProject: false })).toEqual({ action: 'allow' });
    expect(new PermissionPolicy('ask').evaluate({ kind, command: tool.command!(args), outsideProject: false }).action).toBe('ask');
    // Anything else that deletes is still asked about.
    expect(new PermissionPolicy('auto').evaluate({ kind: 'exec', command: 'rm -f *.zip', outsideProject: false }).action).toBe('ask');
  });

  it('moves a zip and a whole folder out of the project, and Undo brings both back as they were', async () => {
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff, 0x10, 0x80]);
    writeFileSync(path.join(dir, 'packlight.zip'), zip);
    mkdirSync(path.join(dir, 'dist', 'assets'), { recursive: true });
    writeFileSync(path.join(dir, 'dist', 'assets', 'app.js'), 'console.log(1);');
    checkpoints.beginTurn();

    const result = await run('rm -rf packlight.zip dist missing.txt');
    expect(result.isError).toBeFalsy();
    expect(result.deleted).toEqual(['packlight.zip', 'dist']);
    expect(result.content).toContain('Deleted packlight.zip, dist. Undo changes brings them back.');
    expect(result.content).toContain('Not there, so nothing to delete: missing.txt.');
    expect(existsSync(path.join(dir, 'packlight.zip'))).toBe(false);
    expect(existsSync(path.join(dir, 'dist'))).toBe(false);

    const undone = await checkpoints.undo(ws);
    expect(undone?.restored.map((p) => path.basename(p)).sort()).toEqual(['dist', 'packlight.zip']);
    expect(readFileSync(path.join(dir, 'packlight.zip')).equals(zip)).toBe(true);
    expect(readFileSync(path.join(dir, 'dist', 'assets', 'app.js'), 'utf8')).toBe('console.log(1);');
  });
});
