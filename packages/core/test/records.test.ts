import { execSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_KIT_TSX } from '../src/design/appKit';
import { APP_WIDGETS_TSX } from '../src/design/appWidgets';
import { DASHBOARDS, dashboardTsx } from '../src/design/dashboards';
import { deskAppTs, deskKitTsx, deskLayoutTsx, deskPageTsx, deskSections, deskSiteTs } from '../src/design/deskFrame';
import { addRecords, addRecordsTool, recordsProblems, tidyRecords, type RecordsArgs } from '../src/node/records';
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
const SERVICES: RecordsArgs = { name: 'service', page: 'Services', currency: 'INR', fields: [{ name: 'name', type: 'text', required: true }, { name: 'price', type: 'money', required: true }, { name: 'minutes', type: 'number' }] };
const PAYMENTS: RecordsArgs = { name: 'payment', page: 'Payments', currency: 'INR', fields: [{ name: 'student', type: 'text', required: true }, { name: 'amount', type: 'money', required: true }, { name: 'month', type: 'month' }, { name: 'status', type: 'choice', options: ['Due', 'Paid'] }] };
const BOOKINGS: RecordsArgs = { name: 'booking', page: 'Bookings', currency: 'INR', fields: [{ name: 'pet', type: 'text', required: true }, { name: 'owner', type: 'text' }, { name: 'day', type: 'date', required: true }, { name: 'time', type: 'time' }, { name: 'service', type: 'choice', options: ['Bath', 'Haircut'] }] };
const LESSONS: RecordsArgs = { name: 'lesson', page: 'Lessons', fields: [{ name: 'student', type: 'text', required: true }, { name: 'day', type: 'date', required: true }, { name: 'time', type: 'time' }, { name: 'subject', type: 'choice', options: ['Maths', 'Science'] }] };
/** What the pet salon's model sent (15 Dec): the service as a "choice" with no options. */
const APPOINTMENTS = { name: 'appointment', page: 'Appointments', fields: [{ name: 'pet', type: 'text', required: true }, { name: 'serviceId', type: 'choice', required: true }, { name: 'day', type: 'date', required: true }, { name: 'time', type: 'time' }] } as RecordsArgs;
const checkpoints = { record() {} };

function kitFiles(): Record<string, string> {
  const sections = deskSections(TUITION);
  const files: Record<string, string> = {
    'package.json': '{ "name": "tuition-fees" }',
    'src/components/ui.tsx': APP_KIT_TSX,
    'src/components/widgets.tsx': APP_WIDGETS_TSX,
    'src/components/desk.tsx': deskKitTsx(),
    'src/data/site.ts': deskSiteTs('Tuition Tracker', 'Fees and students', 'Teaching desk'),
    'src/data/app.ts': deskAppTs(sections),
    // The frame in each of its navigations, the side panel that opens and closes among them (28 Nov).
    'src/components/Layout.tsx': deskLayoutTsx('sidebar'),
    'src/components/LayoutTop.tsx': deskLayoutTsx('top'),
    'src/components/LayoutPill.tsx': deskLayoutTsx('pill'),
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

  it('lays the list out for what the records are: people with initials, things offered as cards, the rest as a table', async () => {
    const ws = new MemoryWorkspace(kitFiles());
    await addRecords(ws, STUDENTS, { checkpoints });
    await addRecords(ws, SERVICES, { checkpoints });
    await addRecords(ws, PAYMENTS, { checkpoints });
    await addRecords(ws, BOOKINGS, { checkpoints });
    await addRecords(ws, LESSONS, { checkpoints });
    expect(await ws.readFile('/src/pages/Bookings.tsx')).toContain('byDay(shown)');
    // Lessons spread over the month: a month grid (28 Nov: every dated list was the same day-by-day list).
    const lessons = await ws.readFile('/src/pages/Lessons.tsx');
    expect(lessons).toContain('<MonthView items={shown}');
    expect(syntaxError('/src/pages/Lessons.tsx', lessons)).toBeUndefined();
    expect(await missingNames(ws, '/src/pages/Lessons.tsx', lessons)).toEqual([]);
    const students = await ws.readFile('/src/pages/Students.tsx');
    const services = await ws.readFile('/src/pages/Services.tsx');
    const payments = await ws.readFile('/src/pages/Payments.tsx');
    expect(students).toContain('initials(name)');
    expect(services).toContain('const PRICE =');
    expect(payments).toContain('records-table');
    for (const [file, text] of [['/src/pages/Students.tsx', students], ['/src/pages/Services.tsx', services], ['/src/pages/Payments.tsx', payments]] as const) {
      expect(syntaxError(file, text), file).toBeUndefined();
      expect(await missingNames(ws, file, text), file).toEqual([]);
    }
  });

  it('never writes over a page the agent already built, and says what is wrong with a spec', async () => {
    const ws = new MemoryWorkspace({ ...kitFiles(), 'src/pages/Students.tsx': 'export function Students() { return <p>Mine</p>; }' });
    expect(await addRecords(ws, STUDENTS, { checkpoints })).toMatch(/^Not added: src\/pages\/Students\.tsx already has its own page/);
    expect(recordsProblems({ name: '!', fields: [] }).join(' ')).toContain('give fields');
  });

  it('puts small slips right instead of refusing the whole record', () => {
    const { args, notes } = tidyRecords({ name: 'booking', fields: [{ name: 'id', type: 'text' }, { name: 'service', type: 'select' as never }, { name: 'total', type: 'currency' as never }, { name: 'total', type: 'money' }, { name: 'slot', type: 'interval' as never }] });
    expect(args.fields.map((f) => [f.name, f.type])).toEqual([['service', 'choice'], ['total', 'money'], ['slot', 'text']]);
    expect(notes.join(' ')).toMatch(/"id" was left out.*"total" was there twice/);
    expect(recordsProblems(args)).toEqual([]);
  });

  it('picks a booking\'s service from the services already added, and keeps a text box when there is nothing to pick from', async () => {
    const ws = new MemoryWorkspace(kitFiles());
    await addRecords(ws, SERVICES, { checkpoints });
    const out = await addRecords(ws, APPOINTMENTS, { checkpoints });
    expect(out).toMatch(/^Added appointments/);
    expect(out).toContain('"serviceId" is "service" and is picked from services');
    expect(out).toContain('service: string (one of the services\' name)');
    expect(await ws.readFile('/src/lib/appointments.ts')).toContain("name: 'service', label: \"Service\", type: 'choice', required: true, from: 'services'");
    const page = await ws.readFile('/src/pages/Appointments.tsx');
    expect(page).toContain("import { services } from '../lib/services';");
    expect(page).toContain('return { service: servicesList.map((item) => String(item.name)) };');
    expect(syntaxError('/src/pages/Appointments.tsx', page)).toBeUndefined();
    expect(await missingNames(ws, '/src/pages/Appointments.tsx', page)).toEqual([]);

    const alone = new MemoryWorkspace(kitFiles());
    const tool = await addRecordsTool.prepare!(APPOINTMENTS, { workspace: alone, checkpoints } as never);
    const added = 'content' in tool ? tool : await tool.run();
    expect(String(added.content)).toContain('"serviceId" is a text box');
    expect(await alone.readFile('/src/lib/appointments.ts')).toContain("name: 'serviceId', label: \"Service Id\", type: 'text'");
    expect(await alone.readFile('/src/pages/Appointments.tsx')).not.toContain('usePicks');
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
      const local = new LocalWorkspace(dir);
      // All three layouts: people (students), cards (services with a price), and a table (payments).
      expect(await addRecords(local, STUDENTS, { checkpoints })).toMatch(/^Added/);
      expect(await addRecords(local, SERVICES, { checkpoints })).toMatch(/^Added/);
      expect(await addRecords(local, PAYMENTS, { checkpoints })).toMatch(/^Added/);
      expect(await addRecords(local, BOOKINGS, { checkpoints })).toMatch(/^Added/);
      expect(await addRecords(local, LESSONS, { checkpoints })).toMatch(/^Added/);
      // Picked from another list, in the two layouts that draw it differently (a list by day, a month grid).
      expect(await addRecords(local, APPOINTMENTS, { checkpoints })).toContain('picked from services');
      expect(await addRecords(local, { ...APPOINTMENTS, name: 'class visit', page: 'Visits', layout: 'calendar' }, { checkpoints })).toMatch(/^Added/);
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
