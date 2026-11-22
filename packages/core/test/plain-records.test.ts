import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FileReadTracker } from '../src/agent/state';
import { LocalWorkspace } from '../src/node/local-workspace';
import { writeFileTool } from '../src/tools/write';

let root: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'fac-plain-'));
  await mkdir(path.join(root, 'app', 'src'), { recursive: true });
  await writeFile(path.join(root, 'app', 'package.json'), '{}');
});

afterAll(() => rm(root, { recursive: true, force: true }));

const tracker = new FileReadTracker();
const write = async (file: string, request: string) => {
  const ctx = { workspace: new LocalWorkspace(root), signal: new AbortController().signal, files: tracker, checkpoints: { record() {} }, todos: { get: () => [], set() {} }, request } as never;
  const prepared = await writeFileTool.prepare!({ path: file, content: '<!doctype html>\n<title>Fees</title>\n<main></main>\n' }, ctx);
  return 'content' in prepared ? prepared.content : 'written';
};

describe('an app that keeps records begun by hand as a plain page (tuition rc3, 22 Nov)', () => {
  const tuition = 'Make a small app for a home tuition teacher: a list of students with their class and phone, monthly fees marked paid or due in rupees, a reminder list of who still owes this month. Front end only, save in the browser.';

  it('is sent to create_project once, and written when the same call comes again', async () => {
    expect(await write('index.html', tuition)).toContain("create_project kind 'react'");
    expect(await write('index.html', tuition)).toBe('written');
  });

  it('is left alone inside a project, for a site with nothing to keep, and when plain HTML was asked for', async () => {
    const other = 'Make an app to track my gym members and mark their monthly fees paid. Front end only.';
    expect(await write('app/public/extra.html', other)).toBe('written');
    expect(await write('bakery.html', 'A one-page site for my bakery with our menu and opening hours.')).toBe('written');
    expect(await write('plain.html', `${other} Plain HTML, no framework.`)).toBe('written');
    // Still said once for this request, at its first loose page.
    expect(await write('members.html', other)).toContain("create_project kind 'react'");
  });
});
