import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalWorkspace } from '../src/node/local-workspace';
import { loadProjectInstructions } from '../src/node/project';
import { addResource, madeScriptIn, pluralOf, resourceProblems, walkScript, withoutInterfaces, type ResourceArgs } from '../src/node/resource';
import { writeFiles } from '../src/node/scaffold';

const EXPENSE: ResourceArgs = {
  name: 'expense',
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'amount', type: 'number', required: true },
    { name: 'spent on', type: 'date' },
    { name: 'category', type: 'choice', options: ['food', 'travel', 'home'] },
    { name: 'note', type: 'longtext' },
    { name: 'paid', type: 'boolean' },
  ],
};

let root: string;
let app: string;
const recorded: string[] = [];
const ctx = { checkpoints: { record: (file: string) => void recorded.push(file) } };
const read = (rel: string) => readFile(path.join(app, rel), 'utf8');

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'resource-'));
  app = path.join(root, 'spendwise');
  await writeFiles('fullstack', app, 'SpendWise', 'Track what I spend.');
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('add_resource: a record a signed-in user owns, from tested templates', () => {
  it('names things as people write them', () => {
    expect(['note', 'expense', 'category', 'box', 'day'].map(pluralOf)).toEqual(['notes', 'expenses', 'categories', 'boxes', 'days']);
  });

  it('refuses a spec it cannot write well, saying what to change', () => {
    expect(resourceProblems({ name: 'x', fields: [] })).toEqual([
      'name is one word or two, in letters, e.g. "note" or "expense".',
      'give fields: [{ "name": "title", "type": "text", "required": true }, …].',
    ]);
    expect(resourceProblems({ name: 'task', fields: [{ name: 'owner', type: 'text' }, { name: 'level', type: 'choice' }, { name: 'due', type: 'when' as never }] })).toEqual([
      'field "owner" is made by the recipe itself; leave it out.',
      'field "level" is a choice: give its options, e.g. ["low", "medium", "high"].',
      'field "due": type is text, longtext, number, boolean, date, month, choice or ref.',
    ]);
    expect(resourceProblems(EXPENSE)).toEqual([]);
    // A link needs what it links to, and to another kind of record.
    expect(resourceProblems({ name: 'task', fields: [{ name: 'project', type: 'ref' }] })).toEqual(['field "project" is a ref: give "to", the kind of record it links to, e.g. "to": "project".']);
    expect(resourceProblems({ name: 'task', fields: [{ name: 'parent', type: 'ref', to: 'task' }] })[0]).toMatch(/not supported yet/);
  });

  it('writes the model, routes, types and page, and wires them into the server and the router', async () => {
    const ws = new LocalWorkspace(root);
    const said = await addResource(ws, EXPENSE, ctx);
    expect(said).toMatch(/^Added expenses to spendwise: server\/src\/models\/expense\.ts, server\/src\/routes\/expenses\.ts \(mounted at \/api\/expenses behind requireAuth/);
    expect(said).toContain('"resources":'.slice(0, 0) + '[{"path":"/api/expenses","create":{"title":"Check title","amount":3,"spentOn":"2026-12-01","category":"food","note":"Check note","paid":true},"update":{"title":"Changed"}}]');
    // The page check it hands over can be read back, so a failed guess can be given it again.
    expect(madeScriptIn(said)).toEqual({ url: 'http://localhost:5173/expenses', script: walkScript(EXPENSE) });
    expect(madeScriptIn('Not added: spendwise/server/src/models/expense.ts already exists.')).toBeUndefined();

    const model = await read('server/src/models/expense.ts');
    expect(model).toContain("owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },");
    expect(model).toContain("category: { type: String, enum: [\"food\",\"travel\",\"home\"], default: \"food\" },");
    expect(model).toContain('spentOn: { type: Date, default: null },');

    const routes = await read('server/src/routes/expenses.ts');
    // Every query is the signed-in user's own, ids come through idParam, and every answer is typed.
    expect(routes.match(/owner: res\.locals\.userId/g)).toHaveLength(5);
    expect(routes.match(/idParam\(req\)/g)).toHaveLength(3);
    expect(routes).toContain('expenses.use(requireAuth);');
    expect(routes).toContain("import { requireAuth } from '../middleware/auth.js';");
    expect(routes).toContain('satisfies ListAnswer<Expense>');

    const appTs = await read('server/src/app.ts');
    expect(appTs).toContain("import { expenses } from './routes/expenses.js';");
    expect(appTs.indexOf("app.use('/api/expenses', expenses);")).toBeLessThan(appTs.indexOf("app.use('/api', notFound);"));
    expect(appTs.indexOf("app.use('/api/expenses', expenses);")).toBeGreaterThan(appTs.indexOf("app.use('/api/auth', auth);"));

    const shared = await read('server/src/shared/api.ts');
    expect(shared).toContain('export interface Expense {\n  id: string;\n  title: string;\n  amount: number;\n  spentOn: string | null;\n  category: "food" | "travel" | "home";');

    const router = await read('client/src/router.tsx');
    expect(router).toContain("import { Expenses } from './pages/Expenses';");
    expect(router).toMatch(/path: 'expenses',\n\s+element: \(\n\s+<RequireAuth>\n\s+<Expenses \/>/);
    expect(router.indexOf("path: 'expenses'")).toBeLessThan(router.indexOf("{ path: '*', element: <NotFound /> }"));

    const page = await read('client/src/pages/Expenses.tsx');
    expect(page).toContain("await api<ListAnswer<Expense>>('/expenses', { signal })");
    expect(page).toContain('No expenses yet. Add the first one above.');
    expect(page).toContain('role="alert"');
    expect(page).toContain('aria-busy="true"');
    expect(page).toContain("aria-label={editing ? 'Change expense' : 'New expense'}");

    // The project's notes for later chats list it, with where its parts are.
    expect(await read('AGENTS.md')).toMatch(
      /## Records\n<!-- add_resource adds each kind of record here -->\n- expenses \(title, amount, spentOn, category, note, paid\): server\/src\/models\/expense\.ts, \/api\/expenses in server\/src\/routes\/expenses\.ts, the page \/expenses in client\/src\/pages\/Expenses\.tsx\n$/,
    );

    // Reachable without the model: in the app's side panel and a tile on its dashboard.
    // With its list and fields, for the dashboard's real figures: called by title, added up by amount, by category, when spent.
    expect(await read('client/src/data/app.ts')).toContain(
      "  { to: '/dashboard', label: 'Overview' },\n  { to: '/expenses', label: 'Expenses', api: '/expenses', title: 'title', amount: 'amount', group: 'category', date: 'spentOn' },\n];",
    );
    expect(said).toContain("It is in the app's side panel and a tile on its dashboard (client/src/data/app.ts).");

    // Undo knows every file: the three new ones and the recipe's manifest as new, the five changed ones with what they held.
    expect(recorded.map((f) => path.relative(app, f).replace(/\\/g, '/')).sort()).toEqual(
      ['.freeagentcoder/resources/expenses.json', 'AGENTS.md', 'client/src/data/app.ts', 'client/src/pages/Expenses.tsx', 'client/src/router.tsx', 'server/src/app.ts', 'server/src/models/expense.ts', 'server/src/routes/expenses.ts', 'server/src/shared/api.ts'],
    );
  });

  it("gives a later chat the project's notes, from the one project folder in the workspace", async () => {
    const notes = await loadProjectInstructions(root);
    expect(notes?.file).toBe('spendwise/AGENTS.md');
    expect(notes?.content).toMatch(/^\(For the project in spendwise\/: its paths are inside that folder\.\)\n\n# SpendWise: how this project is built/);
    expect(notes?.content).toContain('- expenses (title, amount');
  });

  it("walks the page with its own labels and buttons, for check_page", () => {
    expect(walkScript(EXPENSE)).toBe(
      "await page.fill('Email', 'demo@example.com'); await page.fill('Password', 'Demo-pass-123'); await page.click('Sign in'); await page.waitFor(\"Expenses\");" +
        ' await page.fill("Title", "Walk check"); await page.fill("Amount", "3"); await page.fill("Spent on", "2026-12-01"); await page.fill("Category", "food"); await page.fill("Note", "Walk note"); await page.fill("Paid", true);' +
        ' await page.click("Add expense"); await page.waitFor(\'Walk check\'); await page.click(\'Edit\'); await page.fill("Title", \'Walk changed\'); await page.click(\'Save changes\'); await page.waitFor(\'Walk changed\'); return page.text();',
    );
  });

  it('never writes over a resource that is there', async () => {
    expect(await addResource(new LocalWorkspace(root), EXPENSE, ctx)).toBe('Not added: spendwise/server/src/models/expense.ts already exists. Change it, or pick another name.');
  });

  it('takes over what this task wrote for the record by hand, and never what was there before it', async () => {
    // The order from a real run: the model and its type written by hand, the route mounted, then add_resource.
    const ws = new LocalWorkspace(root);
    const BUDGET: ResourceArgs = { name: 'budget', fields: [{ name: 'month', type: 'text', required: true }, { name: 'limit', type: 'number', required: true }] };
    const sharedFile = path.join(app, 'server/src/shared/api.ts');
    const appFile = path.join(app, 'server/src/app.ts');
    const modelFile = path.join(app, 'server/src/models/budget.ts');
    const sharedBefore = await read('server/src/shared/api.ts');
    const appBefore = await read('server/src/app.ts');
    await writeFile(modelFile, "import mongoose from 'mongoose';\nexport const Budget = mongoose.model('Budget', new mongoose.Schema({ month: String }));\n");
    await writeFile(sharedFile, `${sharedBefore.trimEnd()}\n\n/** A budget for a month. */\nexport interface Budget {\n  id: string;\n  month: string;\n  totals: { limit: number };\n}\n\nexport interface BudgetAnswer {\n  data: Budget;\n}\n`);
    await writeFile(appFile, appBefore.replace("  app.use('/api', notFound)", "  app.use('/api/budgets', budgets);\n  app.use('/api', notFound)").replace(/^/, "import { budgets } from './routes/budgets.js';\n"));

    // Files that were there before the task stay the person's.
    const before = new Map<string, string | null>([[sharedFile, sharedBefore], [appFile, appBefore]]);
    expect(await addResource(ws, BUDGET, { checkpoints: { record() {}, before: (file: string) => before.get(file) } })).toBe(
      'Not added: spendwise/server/src/models/budget.ts already exists. Change it, or pick another name.',
    );

    before.set(modelFile, null);
    const said = await addResource(ws, BUDGET, { checkpoints: { record() {}, before: (file: string) => before.get(file) } });
    expect(said).toMatch(/^Added budgets to spendwise/);
    expect(await read('server/src/models/budget.ts')).toContain("owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },");
    const shared = await read('server/src/shared/api.ts');
    expect(shared.match(/interface Budget\b/g)).toHaveLength(1);
    expect(shared.match(/interface BudgetAnswer\b/g)).toHaveLength(1);
    expect(shared).not.toContain('A budget for a month.');
    expect(shared).not.toContain('totals: { limit: number }');
    const appNow = await read('server/src/app.ts');
    expect(appNow.match(/app\.use\('\/api\/budgets', budgets\);/g)).toHaveLength(1);
    expect(appNow.match(/from '\.\/routes\/budgets\.js'/g)).toHaveLength(1);
  });

  it('writes one a user for each month: a unique index, a save that changes the month that has one, a filtered list', async () => {
    const ws = new LocalWorkspace(root);
    const LIMIT: ResourceArgs = { name: 'spending limit', fields: [{ name: 'month', type: 'month', required: true }, { name: 'limit', type: 'number', required: true }], onePer: 'month' };
    expect(resourceProblems({ ...LIMIT, onePer: 'week' })).toEqual(['onePer "week" is not one of the fields: name the field there is one of a user for each value, e.g. "month".']);
    expect(resourceProblems({ ...LIMIT, onePer: 'limit' })).toEqual(['onePer "limit" must be a required text, month or choice field.']);
    expect(resourceProblems(LIMIT)).toEqual([]);

    const said = await addResource(ws, LIMIT, ctx);
    expect(said).toContain("One spending limit a user for each month: POST /api/spendingLimits with a month that has one changes it (200), else adds it (201); GET /api/spendingLimits?month=… lists that one.");
    expect(said).toContain('"create":{"month":"2026-12","limit":3}');
    const model = await read('server/src/models/spendingLimit.ts');
    expect(model).toContain('spendingLimitSchema.index({ owner: 1, month: 1 }, { unique: true });');
    expect(model).toContain(String.raw`month: { type: String, match: /^\d{4}-(0[1-9]|1[0-2])$/, required: true },`);
    const routes = await read('server/src/routes/spendingLimits.ts');
    expect(routes).toContain(String.raw`month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Pick a month'),`);
    expect(routes).toContain("const wanted = typeof req.query.month === 'string' ? req.query.month : undefined;");
    expect(routes).toContain("const mine = { owner: res.locals.userId, month: req.body.month };");
    expect(routes).toContain('res.status(had ? 200 : 201)');
    const page = await read('client/src/pages/SpendingLimits.tsx');
    expect(page).toContain('type="month"');
    expect(page).toContain('One for each month: adding one for a month that has one changes it.');
    expect(page).toContain('[data, ...(list ?? []).filter((item) => item.id !== data.id)]');
    // Its month is its date on the dashboard.
    expect(await read('client/src/data/app.ts')).toContain("{ to: '/spendingLimits', label: 'Spending limits', api: '/spendingLimits', amount: 'limit', date: 'month' },");
  });

  it("links one kind of record to another: the id, only the user's own, picked from their own on the page", async () => {
    const ws = new LocalWorkspace(root);
    const TASK: ResourceArgs = {
      name: 'task',
      fields: [
        { name: 'title', type: 'text', required: true },
        { name: 'project', type: 'ref', to: 'projects', required: true },
        { name: 'follow up', type: 'ref', to: 'project' },
      ],
    };
    // What it links to must be there first, and it says so.
    expect(await addResource(ws, TASK, ctx)).toMatch(/^Not added: project links to "projects", which is not in the app yet\. Add it first with add_resource/);
    expect(await addResource(ws, { name: 'project', fields: [{ name: 'name', type: 'text', required: true }] }, ctx)).toMatch(/^Added projects/);
    const said = await addResource(ws, TASK, ctx);
    expect(said).toMatch(/^Added tasks/);
    expect(said).toContain('"project":"$ref:/api/projects"');
    expect(said).toContain("The page picks it from the user's own projects. In check_api, list /api/projects first in the same call");

    const model = await read('server/src/models/task.ts');
    expect(model).toContain("project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, index: true },");
    expect(model).toContain("followUp: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', default: null, index: true },");

    const routes = await read('server/src/routes/tasks.ts');
    // One import for the two links, each checked as the user's own on add and on change, and the list filtered by either.
    expect(routes.match(/import \{ ProjectModel \} from '\.\.\/models\/project\.js';/g)).toHaveLength(1);
    expect(routes).toContain("if (body.project && !(await ProjectModel.exists({ _id: body.project, owner }))) throw new HttpError(400, 'Pick one of your projects');");
    expect(routes).toContain("if (body.followUp && !(await ProjectModel.exists({ _id: body.followUp, owner }))) throw new HttpError(400, 'Pick one of your projects');");
    expect(routes.match(/await ownLinks\(req\.body, res\.locals\.userId\);/g)).toHaveLength(2);
    expect(routes).toContain('filter.project = req.query.project;');
    expect(routes).toContain("project: doc.project ? String(doc.project) : '',");
    expect(routes).toContain('followUp: doc.followUp ? String(doc.followUp) : null,');

    expect(await read('server/src/shared/api.ts')).toMatch(/export interface Task \{[^}]*project: string;\n  followUp: string \| null;/);
    // Mounted for real: the starter's comment gives app.use('/api/tasks', tasks) as an example, which once read as mounted.
    expect((await read('server/src/app.ts')).replace(/^\s*\/\/.*$/gm, '')).toContain("app.use('/api/tasks', tasks);");
    const page = await read('client/src/pages/Tasks.tsx');
    expect(page).toContain("import type { ListAnswer, Task, TaskAnswer, Project } from '../shared/api';");
    expect(page.match(/api<ListAnswer<Project>>\('\/projects'/g)).toHaveLength(2);
    expect(page).toContain("if (choices[0]) setForm((f) => (f.project ? f : { ...f, project: choices[0]!.id }));");
    expect(page).toContain("setForm(({ ...EMPTY, project: projectChoices[0]?.id ?? '' }));");
    expect(page).toContain('followUp: form.followUp || null,');
    // The walk leaves the links as the page picks them.
    expect(walkScript(TASK)).not.toMatch(/fill\('(Project|Follow up)'/);
  });

  it('takes a type out by its braces, with its doc comment, and leaves the rest', () => {
    const text = "export interface A {\n  a: string;\n}\n\n/** The budget. */\nexport interface Budget {\n  totals: { limit: number };\n}\n\nexport interface BudgetAnswer {\n  data: Budget;\n}\n";
    expect(withoutInterfaces(text, ['Budget'])).toBe("export interface A {\n  a: string;\n}\n\nexport interface BudgetAnswer {\n  data: Budget;\n}\n");
    expect(withoutInterfaces(text, ['Budget', 'BudgetAnswer'])).toBe('export interface A {\n  a: string;\n}\n');
    expect(withoutInterfaces(text, ['Missing'])).toBe(text);
  });

  it('says what to do outside a full-stack project', async () => {
    const empty = await mkdtemp(path.join(tmpdir(), 'resource-none-'));
    try {
      expect(await addResource(new LocalWorkspace(empty), EXPENSE, ctx)).toMatch(/^Not added: no full-stack project here/);
    } finally {
      await rm(empty, { recursive: true, force: true });
    }
  });
});

describe('add_resource with existing: fields added to a kind of record that is there, its data kept', () => {
  const NOTE: ResourceArgs = { name: 'note', project: 'notesapp', fields: [{ name: 'title', type: 'text', required: true }, { name: 'body', type: 'longtext' }] };
  let notesApp: string;
  const at = (rel: string) => readFile(path.join(notesApp, rel), 'utf8');

  beforeAll(async () => {
    notesApp = path.join(root, 'notesapp');
    await writeFiles('fullstack', notesApp, 'Notes', 'Keep my notes.');
    expect(await addResource(new LocalWorkspace(root), NOTE, ctx)).toMatch(/^Added notes/);
  });

  it('writes the untouched files again with the new fields, optional, and keeps the old ones', async () => {
    const said = await addResource(new LocalWorkspace(root), { name: 'note', project: 'notesapp', existing: true, fields: [{ name: 'pinned', type: 'boolean' }, { name: 'tag', type: 'choice', options: ['work', 'home'], required: true }] }, ctx);
    expect(said).toMatch(/^Added pinned, tag to notes: /);
    expect(said).toContain('optional');
    expect(said).not.toContain('by hand');
    for (const file of ['server/src/models/note.ts', 'server/src/routes/notes.ts', 'client/src/pages/Notes.tsx', 'server/src/shared/api.ts']) {
      const text = await at(file);
      expect(text, file).toContain('pinned');
      expect(text, file).toContain('title');
    }
    // One Note type, not two.
    expect((await at('server/src/shared/api.ts')).match(/export interface Note\b/g)).toHaveLength(1);
  });

  it('gives the exact changes for a file changed by hand, and leaves it as it is', async () => {
    const page = path.join(notesApp, 'client', 'src', 'pages', 'Notes.tsx');
    const edited = `${await readFile(page, 'utf8')}\n// My own change.\n`;
    await writeFile(page, edited);
    const said = await addResource(new LocalWorkspace(root), { name: 'note', project: 'notesapp', existing: true, fields: [{ name: 'due', type: 'date' }] }, ctx);
    expect(said).toContain('client/src/pages/Notes.tsx (changed by hand, so not written again)');
    expect(said).toMatch(/\+ .*due/);
    expect(await readFile(page, 'utf8')).toBe(edited);
    expect(await at('server/src/models/note.ts')).toContain('due');
  });

  it("refuses to change a field's type, and says when there is nothing to add", async () => {
    const ws = new LocalWorkspace(root);
    expect(await addResource(ws, { name: 'note', project: 'notesapp', existing: true, fields: [{ name: 'title', type: 'number' }] }, ctx)).toMatch(/^Not changed: title is already a text field/);
    expect(await addResource(ws, { name: 'note', project: 'notesapp', existing: true, fields: [{ name: 'pinned', type: 'boolean' }] }, ctx)).toMatch(/^Nothing to change/);
  });
});
