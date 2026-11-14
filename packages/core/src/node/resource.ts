import { createHash } from 'node:crypto';
import { lineDiff } from '../util/diff';
import { toolError, type Tool, type ToolContext, type WrittenFile } from '../tools/types';
import { displayPath, type Workspace } from '../workspace/types';

/**
 * add_resource: one kind of record a signed-in user owns (notes, habits, expenses…), written from tested templates
 * into the full-stack starter, the way make_deck lays out a deck: the model names the fields, the code is known-good.
 * In four full-stack runs the notes CRUD was written by hand each time and went wrong the same ways (imports without
 * ".js", req.params typed string | undefined, lists not filtered by owner, answers read as the wrong shape), costing
 * 0.5-1.6M tokens. Here: the model with an owner, routes behind requireAuth that filter every query by the signed-in
 * user, zod validation, typed answers shared with the client, and a client page with list, create, edit and delete
 * and its loading, empty and error states.
 */

export type FieldType = 'text' | 'longtext' | 'number' | 'boolean' | 'date' | 'month' | 'choice' | 'ref';
const FIELD_TYPES: FieldType[] = ['text', 'longtext', 'number', 'boolean', 'date', 'month', 'choice', 'ref'];
/** A month as a month input sends it ("2026-11"), in the code each template writes. */
const MONTH = String.raw`/^\d{4}-(0[1-9]|1[0-2])$/`;
/** A record's id as the client sends it, in the code each template writes. */
const OBJECT_ID = String.raw`/^[a-f\d]{24}$/i`;

export interface FieldSpec {
  name: string;
  type: FieldType;
  required?: boolean;
  /** For choice: the allowed values. */
  options?: string[];
  /** For ref: the kind of record it links to, singular ("project"), added with add_resource before this one. */
  to?: string;
  /** The label people see; defaults to the name in words. */
  label?: string;
}

/** The record a ref field links to, as found in the project (its model, and the routes file that serves it). */
interface Link {
  one: string; // project
  One: string; // Project
  many: string; // projects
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
  /**
   * Add these fields to a kind of record add_resource made earlier (0.6.9 on), instead of making a new one: the files
   * the recipe wrote and nobody changed since are written again with them; for a file changed by hand, the exact
   * changes to make are given. Records made before keep their data; the new fields start empty, so they are optional.
   */
  existing?: boolean;
}

/** What add_resource made, kept beside the project so it can add fields later (the change mode). */
interface Manifest {
  version: 1;
  args: ResourceArgs;
  /** The hash of each file it wrote as it wrote it: unchanged since means it may be written again. */
  files: Record<string, string>;
}

const manifestPath = (ws: Workspace, project: string, many: string) => ws.join(ws.join(ws.join(project, '.freeagentcoder'), 'resources'), `${many}.json`);
const hashOf = (text: string) => createHash('sha1').update(text.replace(/\r\n/g, '\n')).digest('hex');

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
    if (!FIELD_TYPES.includes(f?.type)) problems.push(`field "${f?.name}": type is text, longtext, number, boolean, date, month, choice or ref.`);
    if (f?.type === 'choice' && (!Array.isArray(f.options) || f.options.length < 2)) problems.push(`field "${f?.name}" is a choice: give its options, e.g. ["low", "medium", "high"].`);
    if (f?.type === 'ref') {
      if (!/^[A-Za-z][A-Za-z0-9 _-]{1,40}$/.test(f.to ?? '')) problems.push(`field "${f?.name}" is a ref: give "to", the kind of record it links to, e.g. "to": "project".`);
      else if (camel(f.to!) === camel(args.name ?? '') || camel(f.to!) === camel(pluralOf(args.name ?? ''))) problems.push(`field "${f?.name}" links a ${args.name} to another ${args.name}: not supported yet; link to another kind of record.`);
    }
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

const fieldsOf = (args: ResourceArgs, links: Record<string, Link> = {}) =>
  args.fields.map((f) => ({ ...f, name: camel(f.name), label: f.label ?? sentence(f.name), link: f.type === 'ref' ? links[camel(f.name)] : undefined }));
type Field = ReturnType<typeof fieldsOf>[number];
/** The ref fields, with the record each links to. */
const refsOf = (fields: Field[]) => fields.filter((f): f is Field & { link: Link } => f.type === 'ref' && !!f.link);

/** The shared types, appended to server/src/shared/api.ts. */
function sharedTypes(n: Names, fields: ReturnType<typeof fieldsOf>): string {
  const ts = (f: FieldSpec) =>
    f.type === 'number'
      ? 'number'
      : f.type === 'boolean'
        ? 'boolean'
        : f.type === 'date'
          ? 'string | null'
          : f.type === 'choice'
            ? f.options!.map((o) => JSON.stringify(o)).join(' | ')
            : f.type === 'ref' && !f.required
              ? 'string | null'
              : 'string';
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
      case 'ref':
        return `{ type: mongoose.Schema.Types.ObjectId, ref: '${f.link!.One}'${f.required ? ', required: true' : ', default: null'}, index: true }`;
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
      case 'ref':
        // An empty choice clears an optional link; left out (a change to another field) it stays as it was.
        return f.required
          ? `z.string().regex(${OBJECT_ID}, 'Pick a ${words(f.link!.one)}')`
          : `z.union([z.string().regex(${OBJECT_ID}, 'Pick a ${words(f.link!.one)}'), z.literal(''), z.null()]).optional().transform((value) => (value === '' ? null : value))`;
    }
  };
  const refs = refsOf(fields);
  // A link is to the user's own record only: someone else's id is refused like one that does not exist.
  const ownLinks = refs.length
    ? `
/** Each linked record must be the signed-in user's own: another user's id is refused as if it did not exist. */
async function ownLinks(body: { ${refs.map((f) => `${f.name}?: string | null`).join('; ')} }, owner: string): Promise<void> {
${refs.map((f) => `  if (body.${f.name} && !(await ${f.link.One}Model.exists({ _id: body.${f.name}, owner }))) throw new HttpError(400, 'Pick one of your ${words(f.link.many)}');`).join('\n')}
}
`
    : '';
  const checkLinks = refs.length ? '\n  await ownLinks(req.body, res.locals.userId);' : '';
  const linkImports = [...new Map(refs.map((f) => [f.link.one, `import { ${f.link.One}Model } from '../models/${f.link.one}.js';`])).values()].join('\n');
  // One a user for each value of the key: the list filters by it (?month=2026-11), and adding one for a value that has
  // one changes it (200) instead of failing on the unique index (201 when it is new). A link filters it too (?project=…).
  const list = refs.length
    ? `${n.many}.get('/', async (req, res) => {
  const filter: Record<string, unknown> = { owner: res.locals.userId };${key ? `\n  if (typeof req.query.${key} === 'string') filter.${key} = req.query.${key};` : ''}
${refs.map((f) => `  if (typeof req.query.${f.name} === 'string' && ${OBJECT_ID}.test(req.query.${f.name})) filter.${f.name} = req.query.${f.name};`).join('\n')}
  const docs = await ${n.One}Model.find(filter).sort({ createdAt: -1 }).limit(500).lean<${n.One}Doc[]>();
  res.json({ data: docs.map(to${n.One}) } satisfies ListAnswer<${n.One}>);
});`
    : key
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
    ? `${n.many}.post('/', validateBody(${n.One}Fields), async (req, res) => {${checkLinks}
  const mine = { owner: res.locals.userId, ${key}: req.body.${key} };
  const had = await ${n.One}Model.exists(mine);
  const doc = await ${n.One}Model.findOneAndUpdate(mine, { $set: req.body }, { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }).lean<${n.One}Doc>();
  res.status(had ? 200 : 201).json({ data: to${n.One}(doc!) } satisfies ${n.One}Answer);
});`
    : `${n.many}.post('/', validateBody(${n.One}Fields), async (req, res) => {${checkLinks}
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
      case 'ref':
        return `doc.${f.name} ? String(doc.${f.name}) : ${f.required ? "''" : 'null'}`;
      default:
        return `doc.${f.name} ?? ''`;
    }
  };
  return `import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { idParam, validateBody } from '../middleware/validate.js';
import { ${n.One}Model, type ${n.One}Doc } from '../models/${n.one}.js';${linkImports ? `\n${linkImports}` : ''}
import type { ListAnswer, ${n.One}, ${n.One}Answer } from '../shared/api.js';

/** What a client may set on a ${n.label}; the owner and the dates are the server's. */
const ${n.One}Fields = z.object({
${fields.map((f) => `  ${f.name}: ${zod(f)},`).join('\n')}
});
${ownLinks}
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

${n.many}.patch('/:id', validateBody(${n.One}Fields.partial()), async (req, res) => {${checkLinks}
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
  const refs = refsOf(fields);
  const choicesOf = (f: Field) => `${f.name}Choices`;
  const setChoicesOf = (f: Field) => `set${pascal(f.name)}Choices`;
  const empty = (f: ReturnType<typeof fieldsOf>[number]) =>
    f.type === 'number' ? '0' : f.type === 'boolean' ? 'false' : f.type === 'date' ? "''" : f.type === 'choice' ? JSON.stringify(f.options![0]) : "''";
  const input = (f: ReturnType<typeof fieldsOf>[number]) => {
    const common = `id="${n.one}-${f.name}" className="mt-1 w-full rounded-lg border border-ink/20 bg-transparent px-3 py-2 text-base text-ink focus:border-accent focus:outline-none"`;
    switch (f.type) {
      case 'ref':
        return `<select ${common} value={form.${f.name}} onChange={(e) => set('${f.name}', e.target.value)}${f.required ? ' required' : ''}>
                ${f.required ? `<option value="" disabled>Choose a ${words(f.link!.one)}</option>` : '<option value="">None</option>'}
                {${choicesOf(f)}.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
              </select>
              {${choicesOf(f)}.length === 0 && <span className="mt-1 block text-xs font-normal text-ink/60">No ${words(f.link!.many)} yet: <a href="/${f.link!.many}" className="underline">add one first</a>.</span>}`;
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
    f.type === 'ref'
      ? `${choicesOf(f)}.find((choice) => choice.id === item.${f.name})?.label ?? null`
      : f.type === 'boolean'
      ? `item.${f.name} ? '${f.label}' : null`
      : f.type === 'date'
        ? `item.${f.name} ? new Date(item.${f.name}).toLocaleDateString() : null`
        : f.type === 'number'
          ? `String(item.${f.name})`
          : `item.${f.name} || null`;
  const formType = fields.map((f) => `  ${f.name}: ${f.type === 'number' ? 'number' : f.type === 'boolean' ? 'boolean' : f.type === 'choice' ? `${n.One}['${f.name}']` : 'string'};`).join('\n');
  const toForm = fields
    .map((f) => `    ${f.name}: ${f.type === 'date' ? `item.${f.name} ? item.${f.name}.slice(0, 10) : ''` : f.type === 'ref' ? `item.${f.name} ?? ''` : `item.${f.name}`},`)
    .join('\n');
  const toBody = fields
    .map((f) => `    ${f.name}: ${f.type === 'date' ? `form.${f.name} ? form.${f.name} : null` : f.type === 'ref' && !f.required ? `form.${f.name} || null` : `form.${f.name}`},`)
    .join('\n');
  const details = fields.filter((f) => f !== title);
  // A required link starts on the first of the person's own records, after a save too: never stuck on an empty choice.
  const required = refs.filter((f) => f.required);
  const fresh = required.length ? `({ ...EMPTY, ${required.map((f) => `${f.name}: ${choicesOf(f)}[0]?.id ?? ''`).join(', ')} })` : 'EMPTY';
  const linkTypes = [...new Set(refs.map((f) => f.link.One))].filter((t) => t !== n.One);
  const choiceState = refs
    .map(
      (f) => `  const [${choicesOf(f)}, ${setChoicesOf(f)}] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    api<ListAnswer<${f.link.One}>>('/${f.link.many}', { signal: controller.signal })
      .then(({ data }) => {
        const choices = data.map((item) => ({ id: item.id, label: labelOf(item) }));
        ${setChoicesOf(f)}(choices);${f.required ? `\n        if (choices[0]) setForm((f) => (f.${f.name} ? f : { ...f, ${f.name}: choices[0]!.id }));` : ''}
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
`,
    )
    .join('\n');
  const labelOf = refs.length
    ? `
/** What a linked record is called: its first words (a title or a name), else its id. */
function labelOf(item: object): string {
  const named = Object.entries(item).find(([field, value]) => field !== 'id' && !field.endsWith('At') && typeof value === 'string' && value.trim());
  return named ? String(named[1]) : String((item as { id?: string }).id ?? '');
}
`
    : '';
  return `import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import type { ListAnswer, ${n.One}, ${n.One}Answer${linkTypes.map((t) => `, ${t}`).join('')} } from '../shared/api';
${labelOf}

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
${choiceState}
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
      setForm(${fresh});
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
            <button type="button" onClick={() => { setEditing(null); setForm(${fresh}); }} className="rounded-lg border border-ink/20 px-4 py-2 text-ink">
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
    // A link is left as the page picks it (the first of the user's own records, made by that page's own walk before).
    ...fields.filter((f) => f.type !== 'ref').map((f) => `await page.fill(${JSON.stringify(f.label)}, ${JSON.stringify(value(f))});`),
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

/**
 * The record a ref field links to, as the project has it: its model (models/<one>.ts) and the routes file that imports
 * it, whose name is the plural it is served under (/api/<many>). Undefined when it is not in the project yet.
 */
async function findLink(ws: Workspace, project: string, to: string): Promise<Link | undefined> {
  const p = (...parts: string[]) => parts.reduce((dir, part) => ws.join(dir, part), project);
  const given = camel(to);
  // "projects" as well as "project": the singular is the model's file name.
  for (const one of [...new Set([given, given.replace(/ies$/, 'y'), given.replace(/(?:ses|xes|zes|ches|shes)$/, (s) => s.slice(0, -2)), given.replace(/s$/, '')])]) {
    if ((await ws.stat(p('server', 'src', 'models', `${one}.ts`)))?.type !== 'file') continue;
    const routes = await ws.listDir(p('server', 'src', 'routes')).catch(() => []);
    for (const entry of routes) {
      if (entry.type !== 'file' || !entry.name.endsWith('.ts')) continue;
      const text = await ws.readFile(p('server', 'src', 'routes', entry.name)).catch(() => '');
      if (text.includes(`from '../models/${one}.js'`) && new RegExp(`export const ${entry.name.replace(/\.ts$/, '')}\\b`).test(text)) {
        return { one, One: pascal(one), many: entry.name.replace(/\.ts$/, '') };
      }
    }
    return { one, One: pascal(one), many: pluralOf(one) };
  }
  return undefined;
}

/** Writes the resource into the project; what it did, and the check_api call that proves it. */
export async function addResource(ws: Workspace, args: ResourceArgs, ctx: Pick<ToolContext, 'checkpoints'>, written?: WrittenFile[]): Promise<string> {
  const project = await findProject(ws, args.project);
  if (!project) return 'Not added: no full-stack project here (server/src/app.ts and client/src/router.tsx). Set one up with create_project kind fullstack first.';
  if (args.existing) return addFields(ws, project, args, ctx, written);
  const n = namesOf(args);
  const key = args.onePer ? camel(args.onePer) : undefined;
  const links: Record<string, Link> = {};
  for (const f of args.fields.filter((field) => field.type === 'ref')) {
    const link = await findLink(ws, project, f.to!);
    if (!link) return `Not added: ${camel(f.name)} links to "${f.to}", which is not in the app yet. Add it first with add_resource (name "${f.to}"), then this one.`;
    links[camel(f.name)] = link;
  }
  const fields = fieldsOf(args, links);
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
  // Comments read out first: the starter's own says "mounted here: app.use('/api/tasks', tasks)" as an example, and
  // tasks were taken as mounted and never served (found by the live test on 8 Nov).
  const code = app.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  if (!code.includes(`app.use('/api/${n.many}'`)) {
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
    const entry = `- ${n.labels} (${fields.map((f) => (f.link ? `${f.name} → ${f.link.one}` : f.name)).join(', ')}): server/src/models/${n.one}.ts, /api/${n.many} in server/src/routes/${n.many}.ts, the page /${n.many} in client/src/pages/${n.Many}.tsx`;
    writes.push([notesPath, `${notes.trimEnd()}\n${entry}\n`, notes]);
  }
  // What it made, so fields can be added later without writing them by hand (the change mode).
  const manifest: Manifest = { version: 1, args: { ...args, existing: undefined }, files: { model: hashOf(writes[0]![1]), routes: hashOf(writes[1]![1]), page: hashOf(writes[2]![1]) } };
  const kept = manifestPath(ws, project, n.many);
  writes.push([kept, `${JSON.stringify(manifest, null, 2)}\n`, (await ws.readFile(kept).catch(() => null)) ?? null]);
  for (const [file, content, before] of writes) {
    ctx.checkpoints.record(file, before);
    await ws.writeFile(file, content);
    written?.push({ path: displayPath(ws, file), before, after: content });
  }
  const sample = (f: ReturnType<typeof fieldsOf>[number]) =>
    f.type === 'ref'
      ? `$ref:/api/${f.link!.many}`
      : f.type === 'number' ? 3 : f.type === 'boolean' ? true : f.type === 'date' ? '2026-12-01' : f.type === 'month' ? '2026-12' : f.type === 'choice' ? f.options![0] : `Check ${words(f.name)}`;
  const create = Object.fromEntries(fields.map((f) => [f.name, sample(f)]));
  const linked = refsOf(fields);
  const changed = fields.find((f) => f.type === 'text' || f.type === 'longtext');
  const update = changed ? { [changed.name]: 'Changed' } : {};
  return [
    `Added ${n.labels} to ${ws.relative(project) || 'the project'}: server/src/models/${n.one}.ts, server/src/routes/${n.many}.ts (mounted at /api/${n.many} behind requireAuth; every query filters by the signed-in user), the ${n.One} types in server/src/shared/api.ts, and client/src/pages/${n.Many}.tsx at /${n.many} behind RequireAuth.`,
    `${reachable ? `It is in the app's side panel and a tile on its dashboard (client/src/data/app.ts).` : `Link to /${n.many} from the navigation or dashboard.`} Then prove it: with the server running, check_api with url, and resources [${JSON.stringify({ path: `/api/${n.many}`, create, update })}].`,
    `${PAGE_LINE}http://localhost:5173/${n.many} and script: ${walkScript(args)}`,
    ...(key ? [`One ${n.label} a user for each ${words(key)}: POST /api/${n.many} with a ${key} that has one changes it (200), else adds it (201); GET /api/${n.many}?${key}=… lists that one. Read it from a page with api<ListAnswer<${n.One}>>('/${n.many}?${key}=' + value).`] : []),
    ...(linked.length
      ? [
          `Links: ${linked.map((f) => `${f.name} → a ${words(f.link.one)} (the id; only the user's own, else 400; GET /api/${n.many}?${f.name}=<id> lists those of one ${words(f.link.one)})`).join('; ')}. The page picks it from the user's own ${[...new Set(linked.map((f) => words(f.link.many)))].join(' and ')}. In check_api, list ${[...new Set(linked.map((f) => `/api/${f.link.many}`))].join(' and ')} first in the same call, with a create body each: "$ref:/api/…" is filled with the id of one made for the check.`,
        ]
      : []),
    'Change these files for anything the recipe does not do (a search, a sort, a relation), and keep their patterns: owner on every query, idParam for ids, answers typed with satisfies.',
  ].join('\n');
}

/** The changes from one generated version of a file to the next, as a few lines each a person or a model can apply. */
function changesBetween(before: string, after: string): string {
  return lineDiff(before, after, 2)
    .map((l) => (l.kind === 'gap' ? '…' : `${l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' '} ${l.text}`))
    .join('\n')
    .slice(0, 3_000);
}

/**
 * The change mode (0.6.9 plan §7, "change an app safely"): fields added to a kind of record that is there, with its data
 * kept. The audit's costliest runs added a feature by hand: 1.3–3.0M tokens and 50–150 steps for a monthly budget.
 */
async function addFields(ws: Workspace, project: string, args: ResourceArgs, ctx: Pick<ToolContext, 'checkpoints'>, written?: WrittenFile[]): Promise<string> {
  const n = namesOf(args);
  const p = (...parts: string[]) => parts.reduce((dir, part) => ws.join(dir, part), project);
  const files = { model: p('server', 'src', 'models', `${n.one}.ts`), routes: p('server', 'src', 'routes', `${n.many}.ts`), page: p('client', 'src', 'pages', `${n.Many}.tsx`) };
  const kept = manifestPath(ws, project, n.many);
  const raw = await ws.readFile(kept).catch(() => undefined);
  if (!raw) {
    return `Not changed: ${n.labels} were not made by add_resource in this version, so the recipe cannot update them. Add the fields by hand in ${Object.values(files).map((f) => ws.relative(f)).join(', ')} and the ${n.One} type in server/src/shared/api.ts.`;
  }
  const manifest = JSON.parse(raw) as Manifest;
  const before = manifest.args;
  const had = new Map(before.fields.map((f) => [camel(f.name), f]));
  const added: FieldSpec[] = [];
  for (const f of args.fields) {
    const was = had.get(camel(f.name));
    if (was) {
      if (was.type !== f.type) return `Not changed: ${camel(f.name)} is already a ${was.type} field; changing a field's type is not done by the recipe (records hold the old kind of value). Add a new field instead.`;
      continue;
    }
    // Records made before have no value for it: required would refuse to save them.
    added.push({ ...f, required: false });
  }
  if (!added.length) return `Nothing to change: ${n.labels} already have ${args.fields.map((f) => camel(f.name)).join(', ')}.`;
  const merged: ResourceArgs = { ...before, fields: [...before.fields, ...added], existing: undefined };
  const problems = resourceProblems(merged);
  if (problems.length) return `Not changed:\n${problems.map((x) => `- ${x}`).join('\n')}`;
  const linksOf = async (spec: ResourceArgs) => {
    const links: Record<string, Link> = {};
    for (const f of spec.fields.filter((field) => field.type === 'ref')) {
      const link = await findLink(ws, project, f.to!);
      if (!link) return `${camel(f.name)} links to "${f.to}", which is not in the app yet. Add it first with add_resource (name "${f.to}").`;
      links[camel(f.name)] = link;
    }
    return links;
  };
  const oldLinks = await linksOf(before);
  const newLinks = await linksOf(merged);
  if (typeof newLinks === 'string') return `Not changed: ${newLinks}`;
  const key = merged.onePer ? camel(merged.onePer) : undefined;
  const oldFields = fieldsOf(before, typeof oldLinks === 'string' ? {} : oldLinks);
  const newFields = fieldsOf(merged, newLinks);
  const generated = {
    model: [modelFile(n, oldFields, key), modelFile(n, newFields, key)],
    routes: [routesFile(n, oldFields, key), routesFile(n, newFields, key)],
    page: [pageFile(n, oldFields, key), pageFile(n, newFields, key)],
  } as const;
  const writes: [string, string, string | null][] = [];
  const byHand: string[] = [];
  const nextHashes: Record<string, string> = { ...manifest.files };
  for (const part of ['model', 'routes', 'page'] as const) {
    const file = files[part];
    const now = await ws.readFile(file).catch(() => undefined);
    const [was, next] = generated[part];
    if (now !== undefined && hashOf(now) === manifest.files[part]) {
      writes.push([file, next, now]);
      nextHashes[part] = hashOf(next);
    } else {
      byHand.push(`${ws.relative(file)}${now === undefined ? ' (missing)' : ' (changed by hand, so not written again)'}:\n${changesBetween(was, next)}`);
    }
  }
  const sharedPath = p('server', 'src', 'shared', 'api.ts');
  const shared = await ws.readFile(sharedPath).catch(() => undefined);
  if (shared !== undefined) writes.push([sharedPath, `${withoutInterfaces(shared, [n.One, `${n.One}Answer`]).trimEnd()}\n${sharedTypes(n, newFields)}`, shared]);
  const notesPath = p('AGENTS.md');
  const notes = await ws.readFile(notesPath).catch(() => undefined);
  const line = notes?.split('\n').find((l) => l.startsWith(`- ${n.labels} (`));
  if (notes && line) {
    const entry = `- ${n.labels} (${newFields.map((f) => (f.link ? `${f.name} → ${f.link.one}` : f.name)).join(', ')}): server/src/models/${n.one}.ts, /api/${n.many} in server/src/routes/${n.many}.ts, the page /${n.many} in client/src/pages/${n.Many}.tsx`;
    writes.push([notesPath, notes.replace(line, entry), notes]);
  }
  writes.push([kept, `${JSON.stringify({ version: 1, args: merged, files: nextHashes } satisfies Manifest, null, 2)}\n`, raw]);
  for (const [file, content, was] of writes) {
    ctx.checkpoints.record(file, was);
    await ws.writeFile(file, content);
    written?.push({ path: displayPath(ws, file), before: was, after: content });
  }
  const names = added.map((f) => camel(f.name)).join(', ');
  return [
    `Added ${names} to ${n.labels}: ${writes.filter(([f]) => f !== kept).map(([f]) => ws.relative(f)).join(', ')} written again from the recipe. The ${n.labels} already saved keep their data; ${added.length === 1 ? 'the new field starts' : 'the new fields start'} empty, so ${added.length === 1 ? 'it is' : 'they are'} optional.`,
    ...(byHand.length ? ['Make these changes by hand (they are what the recipe would have written; - is a line to remove, + one to add):', ...byHand] : []),
    `Then prove it: check_api with resources [${JSON.stringify({ path: `/api/${n.many}`, create: Object.fromEntries(newFields.filter((f) => f.required || added.some((a) => camel(a.name) === f.name)).map((f) => [f.name, f.type === 'number' ? 3 : f.type === 'boolean' ? true : f.type === 'date' ? '2026-12-01' : f.type === 'month' ? '2026-12' : f.type === 'choice' ? f.options![0] : f.type === 'ref' ? `$ref:/api/${f.link!.many}` : `Check ${words(f.name)}`])) })}].`,
  ].join('\n');
}

export const addResourceTool: Tool<ResourceArgs> = {
  name: 'add_resource',
  description:
    'Add one kind of record a signed-in user owns (notes, habits, expenses…) to a full-stack project made by create_project kind fullstack, from tested templates: the Mongoose model with an owner, routes under /api/<plural> behind sign-in that only ever touch the user\'s own records, zod validation, shared types, and a client page with list, add, edit and delete and its loading, empty and error states, wired into the router. Field types: text, longtext, number, boolean, date, month ("2026-11"), choice (with options), ref (a link to another kind of record the user owns, with "to": its name, e.g. a task\'s project; add that one first). For one a user for each month, week or kind (a budget a month, a goal a week), give onePer: that field. Use it for each kind of record, also when adding one to an app that is there, instead of writing them by hand, then change the files for anything special. To add fields to a kind it made before, call it again with existing: true and only the new fields.',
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
            to: { type: 'string', description: 'For type ref: the kind of record it links to, singular, e.g. "project"' },
            label: { type: 'string' },
          },
          required: ['name', 'type'],
        },
      },
      onePer: { type: 'string', description: 'Only for one a user for each value of a field: its name, e.g. "month" for a budget a month (a required text, month or choice field)' },
      existing: { type: 'boolean', description: 'true to add these fields to a kind of record add_resource made before (its data is kept), instead of making a new kind' },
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
        const written: WrittenFile[] = [];
        const content = await addResource(ctx.workspace, args, ctx, written);
        return { content, summary: content.startsWith('Added') ? `added ${pluralOf(args.name)}` : 'not added', written };
      },
    };
  },
};
