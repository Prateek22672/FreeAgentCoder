import { toolError, type Tool, type ToolContext } from '../tools/types';
import type { Workspace } from '../workspace/types';

/**
 * add_resource: one kind of record a signed-in user owns (notes, habits, expenses…), written from tested templates
 * into the full-stack starter, the way make_deck lays out a deck: the model names the fields, the code is known-good.
 * In four full-stack runs the notes CRUD was written by hand each time and went wrong the same ways (imports without
 * ".js", req.params typed string | undefined, lists not filtered by owner, answers read as the wrong shape), costing
 * 0.5-1.6M tokens. Here: the model with an owner, routes behind requireAuth that filter every query by the signed-in
 * user, zod validation, typed answers shared with the client, and a client page with list, create, edit and delete
 * and its loading, empty and error states.
 */

export type FieldType = 'text' | 'longtext' | 'number' | 'boolean' | 'date' | 'month' | 'choice';
const FIELD_TYPES: FieldType[] = ['text', 'longtext', 'number', 'boolean', 'date', 'month', 'choice'];
/** A month as a month input sends it ("2026-11"), in the code each template writes. */
const MONTH = String.raw`/^\d{4}-(0[1-9]|1[0-2])$/`;

export interface FieldSpec {
  name: string;
  type: FieldType;
  required?: boolean;
  /** For choice: the allowed values. */
  options?: string[];
  /** The label people see; defaults to the name in words. */
  label?: string;
}

export interface ResourceArgs {
  /** Singular, e.g. "note" or "expense". */
  name: string;
  plural?: string;
  fields: FieldSpec[];
  /**
   * One record a user for each value of this field (a text, month or choice field, required): a budget a month
   * (onePer "month"), a goal a week. Adding one for a value that has one changes it, and the list filters by it.
   */
  onePer?: string;
  /** The project folder holding client/ and server/ (default: found). */
  project?: string;
}

const RESERVED = new Set(['id', '_id', 'owner', 'createdAt', 'updatedAt', 'constructor', 'prototype', '__proto__']);

const camel = (s: string) =>
  s
    .trim()
    .replace(/[^A-Za-z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ''))
    .replace(/^./, (c) => c.toLowerCase());
const pascal = (s: string) => camel(s).replace(/^./, (c) => c.toUpperCase());
const words = (s: string) => camel(s).replace(/([A-Z])/g, ' $1').toLowerCase().trim();
const sentence = (s: string) => words(s).replace(/^./, (c) => c.toUpperCase());
export function pluralOf(word: string): string {
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`;
  if (/(?:s|x|z|ch|sh)$/i.test(word)) return `${word}es`;
  return `${word}s`;
}

/** What is wrong with a spec, if anything. */
export function resourceProblems(args: ResourceArgs): string[] {
  const problems: string[] = [];
  if (!/^[A-Za-z][A-Za-z0-9 _-]{1,40}$/.test(args.name ?? '')) problems.push('name is one word or two, in letters, e.g. "note" or "expense".');
  if (!Array.isArray(args.fields) || !args.fields.length) problems.push('give fields: [{ "name": "title", "type": "text", "required": true }, …].');
  const seen = new Set<string>();
  for (const f of args.fields ?? []) {
    const n = camel(f?.name ?? '');
    if (!/^[a-z][A-Za-z0-9]{0,40}$/.test(n)) problems.push(`field "${f?.name}" needs a plain name, e.g. "dueDate".`);
    else if (RESERVED.has(n)) problems.push(`field "${n}" is made by the recipe itself; leave it out.`);
    else if (seen.has(n)) problems.push(`field "${n}" is listed twice.`);
    seen.add(n);
    if (!FIELD_TYPES.includes(f?.type)) problems.push(`field "${f?.name}": type is text, longtext, number, boolean, date, month or choice.`);
    if (f?.type === 'choice' && (!Array.isArray(f.options) || f.options.length < 2)) problems.push(`field "${f?.name}" is a choice: give its options, e.g. ["low", "medium", "high"].`);
  }
  if (args.onePer !== undefined) {
    const key = (args.fields ?? []).find((f) => camel(f?.name ?? '') === camel(args.onePer!));
    if (!key) problems.push(`onePer "${args.onePer}" is not one of the fields: name the field there is one of a user for each value, e.g. "month".`);
    else if (!['text', 'month', 'choice'].includes(key.type) || !key.required) problems.push(`onePer "${args.onePer}" must be a required text, month or choice field.`);
  }
  return problems;
}

interface Names {
  one: string; // note
  One: string; // Note
  many: string; // notes
  Many: string; // Notes
  label: string; // note
  labels: string; // notes
}

function namesOf(args: ResourceArgs): Names {
  const one = camel(args.name);
  const many = camel(args.plural ?? pluralOf(one));
  return { one, One: pascal(one), many, Many: pascal(many), label: words(one), labels: words(many) };
}

const fieldsOf = (args: ResourceArgs) => args.fields.map((f) => ({ ...f, name: camel(f.name), label: f.label ?? sentence(f.name) }));

/** The shared types, appended to server/src/shared/api.ts. */
function sharedTypes(n: Names, fields: ReturnType<typeof fieldsOf>): string {
  const ts = (f: FieldSpec) =>
    f.type === 'number' ? 'number' : f.type === 'boolean' ? 'boolean' : f.type === 'date' ? 'string | null' : f.type === 'choice' ? f.options!.map((o) => JSON.stringify(o)).join(' | ') : 'string';
  return `
/** A ${n.label} as the client sees it (add_resource). */
export interface ${n.One} {
  id: string;
${fields.map((f) => `  ${f.name}: ${ts(f)};`).join('\n')}
  createdAt: string;
  updatedAt: string;
}

/** POST /api/${n.many}, and GET or PATCH /api/${n.many}/:id. GET /api/${n.many} answers ListAnswer<${n.One}>. */
export interface ${n.One}Answer {
  data: ${n.One};
}
`;
}

function modelFile(n: Names, fields: ReturnType<typeof fieldsOf>, key?: string): string {
  const schema = (f: ReturnType<typeof fieldsOf>[number]) => {
    switch (f.type) {
      case 'text':
        return `{ type: String, trim: true, maxlength: 300${f.required ? ', required: true' : ", default: ''"} }`;
      case 'longtext':
        return `{ type: String, maxlength: 20000${f.required ? ', required: true' : ", default: ''"} }`;
      case 'number':
        return `{ type: Number${f.required ? ', required: true' : ', default: 0'} }`;
      case 'boolean':
        return '{ type: Boolean, default: false }';
      case 'date':
        return `{ type: Date${f.required ? ', required: true' : ', default: null'} }`;
      case 'month':
        return `{ type: String, match: ${MONTH}${f.required ? ', required: true' : ", default: ''"} }`;
      case 'choice':
        return `{ type: String, enum: ${JSON.stringify(f.options)}, default: ${JSON.stringify(f.options![0])}${f.required ? ', required: true' : ''} }`;
    }
  };
  const unique = key ? `\n// One ${n.label} a user for each ${words(key)}: adding one for a ${words(key)} that has one changes it.\n${n.one}Schema.index({ owner: 1, ${key}: 1 }, { unique: true });\n` : '';
  return `import mongoose from 'mongoose';

/** A ${n.label}, owned by the user who made it (add_resource): every query filters by owner. */
const ${n.one}Schema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
${fields.map((f) => `    ${f.name}: ${schema(f)},`).join('\n')}
  },
  { timestamps: true },
);
${unique}
/** A stored ${n.label}, as lean() reads it. */
export type ${n.One}Doc = mongoose.InferSchemaType<typeof ${n.one}Schema> & { _id: mongoose.Types.ObjectId; createdAt: Date; updatedAt: Date };

export const ${n.One}Model = mongoose.model('${n.One}', ${n.one}Schema);
`;
}

function routesFile(n: Names, fields: ReturnType<typeof fieldsOf>, key?: string): string {
  const zod = (f: ReturnType<typeof fieldsOf>[number]) => {
    switch (f.type) {
      case 'text':
        return f.required ? `z.string().trim().min(1, 'Give it a ${words(f.name)}').max(300)` : 'z.string().trim().max(300).optional()';
      case 'longtext':
        return f.required ? `z.string().trim().min(1, 'Write the ${words(f.name)}').max(20000)` : 'z.string().max(20000).optional()';
      case 'number':
        return f.required ? 'z.coerce.number()' : 'z.coerce.number().optional()';
      case 'boolean':
        return 'z.boolean().optional()';
      case 'date':
        return `z.union([z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'Pick a date').transform((value) => new Date(value)), z.null()])${f.required ? '' : '.optional()'}`;
      case 'month':
        return f.required ? `z.string().regex(${MONTH}, 'Pick a month')` : `z.union([z.string().regex(${MONTH}, 'Pick a month'), z.literal('')]).optional()`;
      case 'choice':
        return `z.enum(${JSON.stringify(f.options)})${f.required ? '' : '.optional()'}`;
    }
  };
  // One a user for each value of the key: the list filters by it (?month=2026-11), and adding one for a value that has
  // one changes it (200) instead of failing on the unique index (201 when it is new).
  const list = key
    ? `${n.many}.get('/', async (req, res) => {
  const wanted = typeof req.query.${key} === 'string' ? req.query.${key} : undefined;
  const docs = await ${n.One}Model.find({ owner: res.locals.userId, ...(wanted ? { ${key}: wanted } : {}) }).sort({ createdAt: -1 }).limit(500).lean<${n.One}Doc[]>();
  res.json({ data: docs.map(to${n.One}) } satisfies ListAnswer<${n.One}>);
});`
    : `${n.many}.get('/', async (_req, res) => {
  const docs = await ${n.One}Model.find({ owner: res.locals.userId }).sort({ createdAt: -1 }).limit(500).lean<${n.One}Doc[]>();
  res.json({ data: docs.map(to${n.One}) } satisfies ListAnswer<${n.One}>);
});`;
  const add = key
    ? `${n.many}.post('/', validateBody(${n.One}Fields), async (req, res) => {
  const mine = { owner: res.locals.userId, ${key}: req.body.${key} };
  const had = await ${n.One}Model.exists(mine);
  const doc = await ${n.One}Model.findOneAndUpdate(mine, { $set: req.body }, { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }).lean<${n.One}Doc>();
  res.status(had ? 200 : 201).json({ data: to${n.One}(doc!) } satisfies ${n.One}Answer);
});`
    : `${n.many}.post('/', validateBody(${n.One}Fields), async (req, res) => {
  const created = await ${n.One}Model.create({ ...req.body, owner: res.locals.userId });
  res.status(201).json({ data: to${n.One}(created.toObject() as ${n.One}Doc) } satisfies ${n.One}Answer);
});`;
  const out = (f: ReturnType<typeof fieldsOf>[number]) => {
    switch (f.type) {
      case 'number':
        return `doc.${f.name} ?? 0`;
      case 'boolean':
        return `doc.${f.name} ?? false`;
      case 'date':
        return `doc.${f.name} ? new Date(doc.${f.name}).toISOString() : null`;
      case 'choice':
        return `(doc.${f.name} ?? ${JSON.stringify(f.options![0])}) as ${n.One}['${f.name}']`;
      default:
        return `doc.${f.name} ?? ''`;
    }
  };
  return `import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { idParam, validateBody } from '../middleware/validate.js';
import { ${n.One}Model, type ${n.One}Doc } from '../models/${n.one}.js';
import type { ListAnswer, ${n.One}, ${n.One}Answer } from '../shared/api.js';

/** What a client may set on a ${n.label}; the owner and the dates are the server's. */
const ${n.One}Fields = z.object({
${fields.map((f) => `  ${f.name}: ${zod(f)},`).join('\n')}
});

function to${n.One}(doc: ${n.One}Doc): ${n.One} {
  return {
    id: String(doc._id),
${fields.map((f) => `    ${f.name}: ${out(f)},`).join('\n')}
    createdAt: new Date(doc.createdAt).toISOString(),
    updatedAt: new Date(doc.updatedAt).toISOString(),
  };
}

/** /api/${n.many}: the signed-in user's own ${n.labels}, and nobody else's. */
export const ${n.many} = Router();
${n.many}.use(requireAuth);

${list}

${add}

${n.many}.get('/:id', async (req, res) => {
  const doc = await ${n.One}Model.findOne({ _id: idParam(req), owner: res.locals.userId }).lean<${n.One}Doc>();
  if (!doc) throw new HttpError(404, '${sentence(n.one)} not found');
  res.json({ data: to${n.One}(doc) } satisfies ${n.One}Answer);
});

${n.many}.patch('/:id', validateBody(${n.One}Fields.partial()), async (req, res) => {
  const doc = await ${n.One}Model.findOneAndUpdate({ _id: idParam(req), owner: res.locals.userId }, { $set: req.body }, { returnDocument: 'after', runValidators: true }).lean<${n.One}Doc>();
  if (!doc) throw new HttpError(404, '${sentence(n.one)} not found');
  res.json({ data: to${n.One}(doc) } satisfies ${n.One}Answer);
});

${n.many}.delete('/:id', async (req, res) => {
  const gone = await ${n.One}Model.findOneAndDelete({ _id: idParam(req), owner: res.locals.userId });
  if (!gone) throw new HttpError(404, '${sentence(n.one)} not found');
  res.status(204).end();
});
`;
}

function pageFile(n: Names, fields: ReturnType<typeof fieldsOf>, key?: string): string {
  const title = fields.find((f) => f.type === 'text') ?? fields[0]!;
  const empty = (f: ReturnType<typeof fieldsOf>[number]) =>
    f.type === 'number' ? '0' : f.type === 'boolean' ? 'false' : f.type === 'date' ? "''" : f.type === 'choice' ? JSON.stringify(f.options![0]) : "''";
  const input = (f: ReturnType<typeof fieldsOf>[number]) => {
    const common = `id="${n.one}-${f.name}" className="mt-1 w-full rounded-lg border border-ink/20 bg-transparent px-3 py-2 text-base text-ink focus:border-accent focus:outline-none"`;
    switch (f.type) {
      case 'longtext':
        return `<textarea ${common} rows={3} value={form.${f.name}} onChange={(e) => set('${f.name}', e.target.value)}${f.required ? ' required' : ''} />`;
      case 'number':
        return `<input ${common} type="number" inputMode="decimal" value={form.${f.name}} onChange={(e) => set('${f.name}', Number(e.target.value))}${f.required ? ' required' : ''} />`;
      case 'boolean':
        return `<input id="${n.one}-${f.name}" type="checkbox" className="mt-2 h-4 w-4 accent-accent" checked={form.${f.name}} onChange={(e) => set('${f.name}', e.target.checked)} />`;
      case 'date':
        return `<input ${common} type="date" value={form.${f.name}} onChange={(e) => set('${f.name}', e.target.value)}${f.required ? ' required' : ''} />`;
      case 'month':
        return `<input ${common} type="month" value={form.${f.name}} onChange={(e) => set('${f.name}', e.target.value)}${f.required ? ' required' : ''} />`;
      case 'choice':
        return `<select ${common} value={form.${f.name}} onChange={(e) => set('${f.name}', e.target.value as Form['${f.name}'])}>\n${f.options!.map((o) => `                ${'  '}<option value=${JSON.stringify(o)}>${sentence(o)}</option>`).join('\n')}\n              </select>`;
      default:
        return `<input ${common} value={form.${f.name}} onChange={(e) => set('${f.name}', e.target.value)}${f.required ? ' required' : ''} />`;
    }
  };
  const show = (f: ReturnType<typeof fieldsOf>[number]) =>
    f.type === 'boolean'
      ? `item.${f.name} ? '${f.label}' : null`
      : f.type === 'date'
        ? `item.${f.name} ? new Date(item.${f.name}).toLocaleDateString() : null`
        : f.type === 'number'
          ? `String(item.${f.name})`
          : `item.${f.name} || null`;
  const formType = fields.map((f) => `  ${f.name}: ${f.type === 'number' ? 'number' : f.type === 'boolean' ? 'boolean' : f.type === 'choice' ? `${n.One}['${f.name}']` : 'string'};`).join('\n');
  const toForm = fields.map((f) => `    ${f.name}: ${f.type === 'date' ? `item.${f.name} ? item.${f.name}.slice(0, 10) : ''` : `item.${f.name}`},`).join('\n');
  const toBody = fields.map((f) => `    ${f.name}: ${f.type === 'date' ? `form.${f.name} ? form.${f.name} : null` : `form.${f.name}`},`).join('\n');
  const details = fields.filter((f) => f !== title);
  return `import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import type { ListAnswer, ${n.One}, ${n.One}Answer } from '../shared/api';

/** The form's values: what a person types, before it becomes a ${n.label}. */
interface Form {
${formType}
}

const EMPTY: Form = {
${fields.map((f) => `  ${f.name}: ${empty(f)},`).join('\n')}
};

function formOf(item: ${n.One}): Form {
  return {
${toForm}
  };
}

function bodyOf(form: Form) {
  return {
${toBody}
  };
}

/** The signed-in user's ${n.labels} (add_resource): list, add, change and delete, with loading, empty and error states. */
export function ${n.Many}() {
  const [items, setItems] = useState<${n.One}[] | null>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState<Form>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function load(signal?: AbortSignal) {
    setError('');
    try {
      setItems((await api<ListAnswer<${n.One}>>('/${n.many}', { signal })).data);
    } catch (e) {
      if (!signal?.aborted) setError(e instanceof Error ? e.message : String(e));
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { data } = editing
        ? await api<${n.One}Answer>(\`/${n.many}/\${editing}\`, { method: 'PATCH', json: bodyOf(form) })
        : await api<${n.One}Answer>('/${n.many}', { json: bodyOf(form) });
      setItems((list) => (editing ? (list ?? []).map((item) => (item.id === data.id ? data : item)) : [data, ...(list ?? []).filter((item) => item.id !== data.id)]));
      setForm(EMPTY);
      setEditing(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: ${n.One}) {
    if (!window.confirm('Delete this ${n.label}?')) return;
    const before = items;
    setItems((list) => (list ?? []).filter((x) => x.id !== item.id));
    try {
      await api<void>(\`/${n.many}/\${item.id}\`, { method: 'DELETE' });
    } catch (e) {
      setItems(before);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section className="mx-auto max-w-4xl px-5 py-12">
      <h1 className="text-3xl font-bold tracking-tight text-ink">${sentence(n.many)}</h1>${key ? `\n      <p className="mt-2 text-sm text-ink/60">One for each ${words(key)}: adding one for a ${words(key)} that has one changes it.</p>` : ''}

      <form onSubmit={save} className="mt-8 grid gap-4 rounded-2xl border border-ink/10 bg-paper p-6 shadow-sm sm:grid-cols-2" aria-label={editing ? 'Change ${n.label}' : 'New ${n.label}'}>
${fields
  .map(
    (f) => `        <label htmlFor="${n.one}-${f.name}" className="${f.type === 'longtext' ? 'sm:col-span-2 ' : ''}text-sm font-medium text-ink">
          ${f.label}${f.required ? '' : ' <span className="font-normal text-ink/60">(optional)</span>'}
          ${input(f)}
        </label>`,
  )
  .join('\n')}
        <div className="flex gap-3 sm:col-span-2">
          <button type="submit" disabled={saving} className="rounded-lg bg-ink px-4 py-2 font-medium text-paper disabled:opacity-60">
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add ${n.label}'}
          </button>
          {editing && (
            <button type="button" onClick={() => { setEditing(null); setForm(EMPTY); }} className="rounded-lg border border-ink/20 px-4 py-2 text-ink">
              Cancel
            </button>
          )}
        </div>
      </form>

      {error && (
        <div role="alert" className="mt-6 flex items-center justify-between gap-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="font-medium underline">Try again</button>
        </div>
      )}

      {items === null && !error && (
        <ul className="mt-8 space-y-3" aria-busy="true" aria-label="Loading ${n.labels}">
          {[0, 1, 2].map((i) => <li key={i} className="h-16 animate-pulse rounded-xl bg-ink/10" />)}
        </ul>
      )}

      {items && items.length === 0 && (
        <p className="mt-10 rounded-xl border border-dashed border-ink/20 px-6 py-10 text-center text-ink/60">No ${n.labels} yet. Add the first one above.</p>
      )}

      {items && items.length > 0 && (
        <ul className="mt-8 space-y-3">
          {items.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-4 rounded-xl border border-ink/10 bg-paper px-5 py-4">
              <div className="min-w-0">
                <p className="truncate font-medium text-ink">{${title.type === 'text' || title.type === 'longtext' ? `item.${title.name} || 'Untitled'` : `String(item.${title.name})`}}</p>
${details.length ? `                <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-ink/60">\n${details.map((f) => `                  {(${show(f)}) ? <span>{${show(f)}}</span> : null}`).join('\n')}\n                </p>` : ''}
              </div>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => { setEditing(item.id); setForm(formOf(item)); }} className="rounded-lg border border-ink/20 px-3 py-1.5 text-sm text-ink" aria-label="Edit ${n.label}">Edit</button>
                <button type="button" onClick={() => void remove(item)} className="rounded-lg border border-ink/20 px-3 py-1.5 text-sm text-red-700" aria-label="Delete ${n.label}">Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
`;
}

/**
 * The page used as a person uses it, for check_page: signed in with the demo account, a record added through the form,
 * seen in the list, changed, and seen changed. Its labels and buttons are the page's own, so nothing is guessed: models
 * wrote nine browser scripts by guess in one run ("Email" on the home page, "Save" for a button called "Add note").
 * Delete is left to check_api: its confirm dialog needs a person.
 */
export function walkScript(args: ResourceArgs): string {
  const n = namesOf(args);
  const fields = fieldsOf(args);
  const title = fields.find((f) => f.type === 'text') ?? fields.find((f) => f.type === 'longtext');
  const value = (f: ReturnType<typeof fieldsOf>[number]) =>
    f === title ? 'Walk check' : f.type === 'number' ? '3' : f.type === 'boolean' ? true : f.type === 'date' ? '2026-12-01' : f.type === 'month' ? '2026-12' : f.type === 'choice' ? f.options![0]! : `Walk ${words(f.name)}`;
  const steps = [
    "await page.fill('Email', 'demo@example.com');",
    "await page.fill('Password', 'Demo-pass-123');",
    "await page.click('Sign in');",
    `await page.waitFor(${JSON.stringify(sentence(n.many))});`,
    ...fields.map((f) => `await page.fill(${JSON.stringify(f.label)}, ${JSON.stringify(value(f))});`),
    `await page.click(${JSON.stringify(`Add ${n.label}`)});`,
    ...(title
      ? [
          "await page.waitFor('Walk check');",
          "await page.click('Edit');",
          `await page.fill(${JSON.stringify(title.label)}, 'Walk changed');`,
          "await page.click('Save changes');",
          "await page.waitFor('Walk changed');",
        ]
      : []),
    'return page.text();',
  ];
  return steps.join(' ');
}

const PAGE_LINE =
  'FreeAgentCoder walks this page in a browser by itself when the task ends (signed in, a record added through the form, changed), so write no browser script for it. The walk it runs: check_page with url ';

/** The text without these interfaces, each with the doc comment right above it, found by matching their braces. */
export function withoutInterfaces(text: string, names: string[]): string {
  let out = text;
  for (const name of names) {
    const head = new RegExp(`(?:/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/[ \\t]*\\n[ \\t]*)?(?:export\\s+)?interface\\s+${name}\\b[^{]*\\{`).exec(out);
    if (!head) continue;
    let depth = 1;
    let i = head.index + head[0].length;
    for (; i < out.length && depth > 0; i++) {
      if (out[i] === '{') depth++;
      else if (out[i] === '}') depth--;
    }
    if (depth > 0) continue;
    const left = out.slice(0, head.index).replace(/\n*$/, '\n');
    const right = out.slice(i).replace(/^[ \t]*\n*/, '\n');
    out = right.trim() ? left + right : left;
  }
  return out;
}

/**
 * The page check add_resource handed over, read back from what it said: so the editor can give it again when a
 * script written by guess throws (a real run guessed four in a row with this one in hand).
 */
export function madeScriptIn(said: string): { url: string; script: string } | undefined {
  const line = said.split('\n').find((l) => l.startsWith(PAGE_LINE));
  const made = line ? /^(\S+) and script: (.+)$/.exec(line.slice(PAGE_LINE.length)) : null;
  return made ? { url: made[1]!, script: made[2]!.trim() } : undefined;
}

/** The folder holding server/src/app.ts and client/src/router.tsx. */
async function findProject(ws: Workspace, given?: string): Promise<string | undefined> {
  const candidates = given ? [ws.resolve(given)] : [ws.root, ...(await ws.listDir(ws.root).catch(() => [])).filter((e) => e.type === 'dir').map((e) => ws.join(ws.root, e.name))];
  for (const dir of candidates) {
    const app = await ws.stat(ws.join(ws.join(ws.join(dir, 'server'), 'src'), 'app.ts'));
    const router = await ws.stat(ws.join(ws.join(ws.join(dir, 'client'), 'src'), 'router.tsx'));
    if (app?.type === 'file' && router?.type === 'file') return dir;
  }
  return undefined;
}

/** Writes the resource into the project; what it did, and the check_api call that proves it. */
export async function addResource(ws: Workspace, args: ResourceArgs, ctx: Pick<ToolContext, 'checkpoints'>): Promise<string> {
  const project = await findProject(ws, args.project);
  if (!project) return 'Not added: no full-stack project here (server/src/app.ts and client/src/router.tsx). Set one up with create_project kind fullstack first.';
  const n = namesOf(args);
  const key = args.onePer ? camel(args.onePer) : undefined;
  const fields = fieldsOf(args);
  const p = (...parts: string[]) => parts.reduce((dir, part) => ws.join(dir, part), project);
  const appPath = p('server', 'src', 'app.ts');
  const sharedPath = p('server', 'src', 'shared', 'api.ts');
  const routerPath = p('client', 'src', 'router.tsx');
  const modelPath = p('server', 'src', 'models', `${n.one}.ts`);
  const routesPath = p('server', 'src', 'routes', `${n.many}.ts`);
  const pagePath = p('client', 'src', 'pages', `${n.Many}.tsx`);
  // A file this task wrote is the recipe's to replace: a model wrote models/budget.ts and the Budget type by hand,
  // then called add_resource, was refused, and spent 2.5M tokens writing the rest by hand too.
  const ours = (file: string) => ctx.checkpoints.before?.(file) === null;
  for (const file of [modelPath, routesPath, pagePath]) {
    if ((await ws.stat(file)) && !ours(file)) return `Not added: ${ws.relative(file)} already exists. Change it, or pick another name.`;
  }
  const app = await ws.readFile(appPath);
  const sharedNow = await ws.readFile(sharedPath).catch(() => undefined);
  const router = await ws.readFile(routerPath);
  if (sharedNow === undefined) return `Not added: ${ws.relative(sharedPath)} is missing; the recipe shares its types through it.`;
  let shared = sharedNow;
  const typeOf = new RegExp(`interface ${n.One}\\b`);
  if (typeOf.test(shared)) {
    const was = ctx.checkpoints.before?.(sharedPath);
    if (typeof was !== 'string' || typeOf.test(was)) return `Not added: server/src/shared/api.ts already has a ${n.One} type.`;
    shared = withoutInterfaces(shared, [n.One, `${n.One}Answer`]);
  }

  // server/src/app.ts: the import beside the others, the router mounted before the 404 for /api; neither twice.
  const mount = `  app.use('/api/${n.many}', ${n.many});`;
  let nextApp: string | undefined = app;
  if (!app.includes(`app.use('/api/${n.many}'`)) {
    nextApp = app.includes("app.use('/api', notFound)") ? app.replace("  app.use('/api', notFound)", `${mount}\n  app.use('/api', notFound)`) : undefined;
  }
  if (!nextApp) return "Not added: server/src/app.ts has no app.use('/api', notFound) line to mount the router before.";
  const importLine = `import { ${n.many} } from './routes/${n.many}.js';`;
  if (!nextApp.includes(`from './routes/${n.many}.js'`)) {
    const lastImport = [...nextApp.matchAll(/^import .*;\s*$/gm)].at(-1);
    const end = lastImport ? lastImport.index! + lastImport[0].trimEnd().length : 0;
    nextApp = lastImport ? `${nextApp.slice(0, end)}\n${importLine}${nextApp.slice(end)}` : `${importLine}\n${nextApp}`;
  }

  // client/src/router.tsx: the page behind RequireAuth, before the catch-all.
  const catchAll = "      { path: '*', element: <NotFound /> },";
  if (!router.includes(catchAll) || !router.includes('RequireAuth')) return 'Not added: client/src/router.tsx is not the starter\'s (no RequireAuth and catch-all route); add the page by hand.';
  let nextRouter = router;
  if (!router.includes(`path: '${n.many}'`)) {
    nextRouter = nextRouter.replace(catchAll, `      {\n        path: '${n.many}',\n        element: (\n          <RequireAuth>\n            <${n.Many} />\n          </RequireAuth>\n        ),\n      },\n${catchAll}`);
  }
  if (!nextRouter.includes(`from './pages/${n.Many}'`)) {
    nextRouter = nextRouter.replace("import { NotFound } from './pages/NotFound';", `import { NotFound } from './pages/NotFound';\nimport { ${n.Many} } from './pages/${n.Many}';`);
  }

  // Their state before the task: null for files that are new (now or earlier in this task).
  const writes: [string, string, string | null][] = [
    [modelPath, modelFile(n, fields, key), null],
    [routesPath, routesFile(n, fields, key), null],
    [pagePath, pageFile(n, fields, key), null],
    [sharedPath, `${shared.trimEnd()}\n${sharedTypes(n, fields)}`, sharedNow],
    [appPath, nextApp, app],
    [routerPath, nextRouter, router],
  ];
  // The page in the app's side panel and as a tile on its dashboard: a run built an expenses page nobody could reach,
  // its link left for the model to add.
  const menuPath = p('client', 'src', 'data', 'app.ts');
  const menu = await ws.readFile(menuPath).catch(() => undefined);
  const listed = !!menu && menu.includes(`'/${n.many}'`);
  // Its list and fields too, so the dashboard shows the person's real records: what each is called, a number to add
  // up, a choice to break them down by, and when.
  const pick = (type: string) => fields.find((f) => f.type === type)?.name;
  const facts = { api: `/${n.many}`, title: pick('text') ?? pick('longtext'), amount: pick('number'), group: pick('choice'), date: pick('date') ?? pick('month') };
  const menuEntry = [`to: '/${n.many}'`, `label: '${sentence(n.labels).replace(/'/g, "\\'")}'`, ...Object.entries(facts).filter(([, v]) => v).map(([k, v]) => `${k}: '${v}'`)].join(', ');
  const nextMenu = menu && !listed ? menu.replace(/\n\];/, `\n  { ${menuEntry} },\n];`) : menu;
  if (menu && nextMenu !== menu) writes.push([menuPath, nextMenu!, menu]);
  const reachable = listed || (!!menu && nextMenu !== menu);
  // The project's notes for later chats list each kind of record and where its parts are.
  const notesPath = p('AGENTS.md');
  const notes = await ws.readFile(notesPath).catch(() => undefined);
  if (notes?.includes('## Records')) {
    const entry = `- ${n.labels} (${fields.map((f) => f.name).join(', ')}): server/src/models/${n.one}.ts, /api/${n.many} in server/src/routes/${n.many}.ts, the page /${n.many} in client/src/pages/${n.Many}.tsx`;
    writes.push([notesPath, `${notes.trimEnd()}\n${entry}\n`, notes]);
  }
  for (const [file, content, before] of writes) {
    ctx.checkpoints.record(file, before);
    await ws.writeFile(file, content);
  }
  const sample = (f: ReturnType<typeof fieldsOf>[number]) =>
    f.type === 'number' ? 3 : f.type === 'boolean' ? true : f.type === 'date' ? '2026-12-01' : f.type === 'month' ? '2026-12' : f.type === 'choice' ? f.options![0] : `Check ${words(f.name)}`;
  const create = Object.fromEntries(fields.map((f) => [f.name, sample(f)]));
  const changed = fields.find((f) => f.type === 'text' || f.type === 'longtext');
  const update = changed ? { [changed.name]: 'Changed' } : {};
  return [
    `Added ${n.labels} to ${ws.relative(project) || 'the project'}: server/src/models/${n.one}.ts, server/src/routes/${n.many}.ts (mounted at /api/${n.many} behind requireAuth; every query filters by the signed-in user), the ${n.One} types in server/src/shared/api.ts, and client/src/pages/${n.Many}.tsx at /${n.many} behind RequireAuth.`,
    `${reachable ? `It is in the app's side panel and a tile on its dashboard (client/src/data/app.ts).` : `Link to /${n.many} from the navigation or dashboard.`} Then prove it: with the server running, check_api with url, and resources [${JSON.stringify({ path: `/api/${n.many}`, create, update })}].`,
    `${PAGE_LINE}http://localhost:5173/${n.many} and script: ${walkScript(args)}`,
    ...(key ? [`One ${n.label} a user for each ${words(key)}: POST /api/${n.many} with a ${key} that has one changes it (200), else adds it (201); GET /api/${n.many}?${key}=… lists that one. Read it from a page with api<ListAnswer<${n.One}>>('/${n.many}?${key}=' + value).`] : []),
    'Change these files for anything the recipe does not do (a search, a sort, a relation), and keep their patterns: owner on every query, idParam for ids, answers typed with satisfies.',
  ].join('\n');
}

export const addResourceTool: Tool<ResourceArgs> = {
  name: 'add_resource',
  description:
    'Add one kind of record a signed-in user owns (notes, habits, expenses…) to a full-stack project made by create_project kind fullstack, from tested templates: the Mongoose model with an owner, routes under /api/<plural> behind sign-in that only ever touch the user\'s own records, zod validation, shared types, and a client page with list, add, edit and delete and its loading, empty and error states, wired into the router. Field types: text, longtext, number, boolean, date, month ("2026-11"), choice (with options). For one a user for each month, week or kind (a budget a month, a goal a week), give onePer: that field. Use it for each kind of record, also when adding one to an app that is there, instead of writing them by hand, then change the files for anything special.',
  parameters: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Singular, e.g. "note", "expense", "habit"' },
      plural: { type: 'string', description: 'Only when not just adding s, e.g. "people"' },
      fields: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            type: { type: 'string', enum: FIELD_TYPES },
            required: { type: 'boolean' },
            options: { type: 'array', items: { type: 'string' } },
            label: { type: 'string' },
          },
          required: ['name', 'type'],
        },
      },
      onePer: { type: 'string', description: 'Only for one a user for each value of a field: its name, e.g. "month" for a budget a month (a required text, month or choice field)' },
      project: { type: 'string', description: 'The folder with client/ and server/, when not found by itself' },
    },
    required: ['name', 'fields'],
  },
  kind: 'write',
  label: (a) => `Add ${a.name ?? 'a resource'} to the app`,
  async prepare(args, ctx) {
    const problems = resourceProblems(args);
    if (problems.length) return toolError(`Not added:\n${problems.map((p) => `- ${p}`).join('\n')}`);
    return {
      run: async () => {
        const content = await addResource(ctx.workspace, args, ctx);
        return { content, summary: content.startsWith('Added') ? `added ${pluralOf(args.name)}` : 'not added' };
      },
    };
  },
};
