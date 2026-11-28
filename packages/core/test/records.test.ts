import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_KIT_TSX } from '../src/design/appKit';
import { APP_WIDGETS_TSX } from '../src/design/appWidgets';
import { DASHBOARDS, dashboardTsx } from '../src/design/dashboards';
import { deskKitTsx, deskPageTsx, deskSections, deskSiteTs } from '../src/design/deskFrame';
import { addRecords, recordsProblems, type RecordsArgs } from '../src/node/records';
import { LocalWorkspace } from '../src/node/local-workspace';
import { missingNames } from '../src/tools/imports';
import { syntaxError } from '../src/util/syntax';
import { MemoryWorkspace } from '../src/workspace/memory';

const TUITION = 'Make a small app for a home tuition teacher: a list of students with their class and phone, monthly fees marked paid or due in rupees.';
const STUDENTS: RecordsArgs = {
  name: 'student',
  currency: 'INR',
  fields: [
    { name: 'name', type: 'text', required: true },
    { name: 'class', label: 'Class', type: 'choice', options: ['Class 6', 'Class 7', 'Class 8'], required: true },
    { name: 'phone', type: 'phone' },
    { name: 'monthly fee', type: 'money', required: true },
    { name: 'joined', type: 'date' },
    { name: 'notes', type: 'longtext' },
    { name: 'active', type: 'boolean' },
  ],
};
const checkpoints = { record() {} };

function kitFiles(): Record<string, string> {
  const sections = deskSections(TUITION);
  const files: Record<string, string> = {
    'package.json': '{ "name": "tuition-fees" }',
    'src/components/ui.tsx': APP_KIT_TSX,
    'src/components/widgets.tsx': APP_WIDGETS_TSX,
    'src/components/desk.tsx': deskKitTsx(),
    'src/data/site.ts': deskSiteTs('Tuition Tracker', 'Fees and students', 'Teaching desk'),
  };
  for (const section of sections.slice(1)) files[`src/pages/${section.page}.tsx`] = deskPageTsx(section);
  return files;
}

describe('add_records: a kind of record in a front-end app from tested templates (28 Nov: 900 hand-written lines, 2-4M tokens)', () => {
  it('writes the list, the kind and the page, each parsing and importing only what is there', async () => {
    const ws = new MemoryWorkspace(kitFiles());
    const out = await addRecords(ws, STUDENTS, { checkpoints });
    expect(out).toMatch(/^Added students/);
    for (const file of ['/src/lib/records.ts', '/src/lib/students.ts', '/src/pages/Students.tsx']) {
      const text = await ws.readFile(file);
      expect(syntaxError(file, text), file).toBeUndefined();
      expect(await missingNames(ws, file, text), file).toEqual([]);
    }
    const page = await ws.readFile('/src/pages/Students.tsx');
    // The starter's own line under the title is kept, and the money reads in rupees.
    expect(page).toContain('Add student');
    expect(await ws.readFile('/src/lib/students.ts')).toContain("currency: \"INR\"");
  });

  it('never writes over a page the agent already built, and says what is wrong with a spec', async () => {
    const ws = new MemoryWorkspace({ ...kitFiles(), 'src/pages/Students.tsx': 'export function Students() { return <p>Mine</p>; }' });
    expect(await addRecords(ws, STUDENTS, { checkpoints })).toMatch(/^Not added: src\/pages\/Students\.tsx already has its own page/);
    expect(recordsProblems({ name: 'student', fields: [{ name: 'id', type: 'text' }] })).toEqual(['field "id" is made by the recipe itself; leave it out.']);
    expect(recordsProblems({ name: 'student', fields: [{ name: 'status', type: 'choice' }] })[0]).toContain('give its options');
  });

  // A real type check, in a project with React and the kit's packages installed: FAC_TYPECHECK_BASE names one (any
  // release-check project made by create_project). Every dashboard layout and the records page must compile strictly.
  const base = process.env.FAC_TYPECHECK_BASE;
  it.skipIf(!base || !existsSync(path.join(base ?? '', 'node_modules')))('compiles strictly with TypeScript in a real project', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'fac-records-tsc-'));
    try {
      for (const [file, text] of Object.entries(kitFiles())) {
        mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
        writeFileSync(path.join(dir, file), text);
      }
      symlinkSync(path.join(base!, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
      writeFileSync(
        path.join(dir, 'tsconfig.json'),
        JSON.stringify({ compilerOptions: { target: 'es2023', lib: ['ES2023', 'DOM'], module: 'esnext', moduleResolution: 'bundler', jsx: 'react-jsx', strict: true, noUnusedLocals: true, noUnusedParameters: true, noEmit: true, skipLibCheck: true, isolatedModules: true, types: ['vite/client'] }, include: ['src'] }),
      );
      await addRecords(new LocalWorkspace(dir), STUDENTS, { checkpoints });
      const sections = deskSections(TUITION);
      for (const layout of DASHBOARDS) writeFileSync(path.join(dir, 'src', 'pages', `Home_${layout.id}.tsx`), dashboardTsx(layout.id, sections, TUITION));
      let output = '';
      try {
        execSync(`"${path.join(base!, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc')}" -p tsconfig.json`, { cwd: dir, stdio: 'pipe', encoding: 'utf8' });
      } catch (error) {
        output = String((error as { stdout?: string }).stdout ?? error);
      }
      expect(output).toBe('');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);
});
