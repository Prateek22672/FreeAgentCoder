import { displayPath, type Workspace } from '../workspace/types';
import { toolError, type Tool, type ToolContext, type WrittenFile } from '../tools/types';
import { pluralOf } from './resource';

/**
 * A kind of record in a front-end app, from tested templates, so a model fills in fields instead of writing every page:
 * the tuition app's model wrote about 900 lines (a store, four pages) and spent 2 to 4 million tokens fighting its own
 * type errors (28 Nov). add_records writes the record's type and its data (kept in the browser), and its page: a list
 * with a search, a table on a computer and cards on a phone, a form to add and edit with each field's own input and the
 * required ones checked, deleting after a confirm, and an empty state, all from the app's kit so it carries the design.
 */

export type RecordFieldType = 'text' | 'longtext' | 'number' | 'money' | 'phone' | 'email' | 'date' | 'time' | 'month' | 'choice' | 'boolean';
const TYPES: RecordFieldType[] = ['text', 'longtext', 'number', 'money', 'phone', 'email', 'date', 'time', 'month', 'choice', 'boolean'];

export interface RecordField {
  name: string;
  type: RecordFieldType;
  label?: string;
  required?: boolean;
  options?: string[];
  /** A pick from another kind of record, by its plural: a booking's service from "services". */
  from?: string;
}

export interface RecordsArgs {
  /** Singular: "student", "payment", "booking". */
  name: string;
  plural?: string;
  fields: RecordField[];
  /** The page it fills: "Students" (src/pages/Students.tsx); by default the plural's name. */
  page?: string;
  /** A currency for money fields, e.g. "INR". */
  currency?: string;
  /** The list's layout; by default people get initials, things offered get cards, the rest a table. */
  layout?: RecordsLayout;
}

const RESERVED = new Set(['id', 'createdAt', 'updatedAt']);
const camel = (s: string) => s.trim().replace(/[^A-Za-z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : '')).replace(/^[A-Z]/, (c) => c.toLowerCase());
const pascal = (s: string) => camel(s).replace(/^[a-z]/, (c) => c.toUpperCase());
const words = (s: string) => camel(s).replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()).trim();

/** Other words models use for the field types. */
const TYPE_WORDS: Record<string, RecordFieldType> = {
  string: 'text', str: 'text', name: 'text', url: 'text', textarea: 'longtext', multiline: 'longtext', notes: 'longtext',
  integer: 'number', int: 'number', float: 'number', decimal: 'number', currency: 'money', price: 'money', amount: 'money',
  tel: 'phone', telephone: 'phone', datetime: 'date', select: 'choice', dropdown: 'choice', enum: 'choice', radio: 'choice', status: 'choice',
  bool: 'boolean', checkbox: 'boolean', toggle: 'boolean', ref: 'choice', reference: 'choice', relation: 'choice', link: 'choice',
};

/**
 * Small slips put right instead of the whole record refused: refused, a model wrote the store and the page by hand, and
 * the pet salon's booking took 1.83M tokens that way (15 Dec: one "choice" with no options, its service).
 */
export function tidyRecords(args: RecordsArgs): { args: RecordsArgs; notes: string[] } {
  if (!Array.isArray(args?.fields)) return { args, notes: [] };
  const notes: string[] = [];
  const seen = new Set<string>();
  const fields: RecordField[] = [];
  for (const f of args.fields) {
    const n = camel(f?.name ?? '');
    if (RESERVED.has(n)) {
      notes.push(`"${n}" was left out: every record has it already.`);
      continue;
    }
    if (n && seen.has(n)) {
      notes.push(`"${n}" was there twice: once was kept.`);
      continue;
    }
    seen.add(n);
    let type = f?.type as RecordFieldType;
    if (!TYPES.includes(type)) {
      type = TYPE_WORDS[String(type ?? '').toLowerCase()] ?? 'text';
      notes.push(`"${f?.name}" was added as ${type}.`);
    }
    fields.push({ ...f, type });
  }
  return { args: { ...args, fields }, notes };
}

/** What is wrong with a spec, if anything. */
export function recordsProblems(args: RecordsArgs): string[] {
  const problems: string[] = [];
  if (!/^[A-Za-z][A-Za-z0-9 _-]{1,40}$/.test(args?.name ?? '')) problems.push('name is the record in one or two words, singular, e.g. "student" or "payment".');
  if (!Array.isArray(args?.fields) || !args.fields.length) problems.push('give fields: [{ "name": "name", "type": "text", "required": true }, { "name": "fee", "type": "money" }, …].');
  const seen = new Set<string>();
  for (const f of args?.fields ?? []) {
    const n = camel(f?.name ?? '');
    if (!/^[a-z][A-Za-z0-9]{0,40}$/.test(n)) problems.push(`field "${f?.name}" needs a plain name, e.g. "dueDate".`);
    else if (RESERVED.has(n)) problems.push(`field "${n}" is made by the recipe itself; leave it out.`);
    else if (seen.has(n)) problems.push(`field "${n}" is there twice.`);
    seen.add(n);
    if (!TYPES.includes(f?.type)) problems.push(`field "${f?.name}" has type "${f?.type}"; use one of ${TYPES.join(', ')}.`);
  }
  if (args?.currency && !/^[A-Z]{3}$/.test(args.currency)) problems.push('currency is a three-letter code, e.g. "INR".');
  if (args?.layout && !RECORDS_LAYOUTS.includes(args.layout)) problems.push('layout is table, people, cards, agenda or calendar (or leave it out).');
  return problems;
}

interface Field {
  name: string;
  type: RecordFieldType;
  label: string;
  required: boolean;
  options: string[];
  /** The kind this is picked from (its list in src/lib), and that record's naming field. */
  from?: string;
  title?: string;
  /** What the model called it, when a link renamed it. */
  wanted?: string;
}

const fieldsOf = (args: RecordsArgs): Field[] =>
  args.fields.map((f) => ({ name: camel(f.name), type: f.type, label: f.label?.trim() || words(f.name), required: !!f.required, options: Array.isArray(f.options) ? f.options : [], ...(f.from?.trim() ? { from: f.from.trim() } : {}) }));

/**
 * A field that means "one of those records" (serviceId, a choice with no list of its own, or from: "services") picks
 * from them, keeping the name picked. With no such records yet, a choice with no options is a text box.
 */
async function linkFields(ws: Workspace, lib: (file: string) => string, own: string, fields: Field[], notes: string[]): Promise<Field[]> {
  const out: Field[] = [];
  const taken = new Set(fields.map((f) => f.name));
  for (const field of fields) {
    const bare = field.name.replace(/(?<=[a-z0-9])(?:Id|ID)$/, '');
    const open = field.type === 'choice' && field.options.length < 2;
    if (!field.from && !open && bare === field.name) {
      out.push(field);
      continue;
    }
    const wanted = field.from ? camel(field.from) : bare;
    let linked: Field | undefined;
    for (const list of [...new Set([wanted, camel(pluralOf(wanted))])]) {
      if (list === own || !/^[a-z][A-Za-z0-9]*$/.test(list)) continue;
      const source = await ws.readFile(lib(`${list}.ts`)).catch(() => '');
      if (!source.includes(`export const ${list} = collection<`)) continue;
      const title = /\{ name: '([A-Za-z0-9]+)', label: "(?:[^"\\]|\\.)*", type: 'text'/.exec(source)?.[1] ?? (/^\s*name\??: string;/m.test(source) ? 'name' : undefined);
      if (!title) continue;
      const name = bare !== field.name && !taken.has(bare) ? bare : field.name;
      linked = { ...field, type: 'choice', options: [], from: list, title, name, label: name === field.name ? field.label : words(name), ...(name !== field.name ? { wanted: field.name } : {}) };
      break;
    }
    if (linked) {
      notes.push(`"${linked.wanted ?? linked.name}" ${linked.wanted ? `is "${linked.name}" and ` : ''}is picked from ${linked.from}: it holds that record's ${linked.title}.`);
      out.push(linked);
    } else if (open || field.from) {
      notes.push(`"${field.name}" is a text box: it named no options, and there is no list to pick it from.`);
      out.push({ ...field, type: field.options.length >= 2 ? 'choice' : 'text', from: undefined });
    } else {
      out.push(field);
    }
  }
  return out;
}

const TS_TYPE: Record<RecordFieldType, string> = { text: 'string', longtext: 'string', number: 'number', money: 'number', phone: 'string', email: 'string', date: 'string', time: 'string', month: 'string', choice: 'string', boolean: 'boolean' };

/** src/lib/records.ts: a list of records kept in this browser, and the hook a page reads it with. Written once. */
export const RECORDS_TS = String.raw`import { useSyncExternalStore } from 'react';

/**
 * Records kept in this browser (localStorage), one list per kind, and the hook a page reads them with: the page draws
 * again whenever the list changes, here or in another tab. Written by add_records; each kind is in its own file beside it.
 */
export interface Collection<T extends { id: string }> {
  all(): T[];
  get(id: string): T | undefined;
  add(item: Omit<T, 'id' | 'createdAt'>): T;
  update(id: string, patch: Partial<Omit<T, 'id'>>): void;
  remove(id: string): void;
  subscribe(listener: () => void): () => void;
}

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export function collection<T extends { id: string; createdAt: string }>(key: string): Collection<T> {
  const listeners = new Set<() => void>();
  let items: T[] = read();
  function read(): T[] {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }
  function save(next: T[]): void {
    items = next;
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Full or blocked storage: the list still works until the page is closed.
    }
    listeners.forEach((listener) => listener());
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === key) {
        items = read();
        listeners.forEach((listener) => listener());
      }
    });
  }
  return {
    all: () => items,
    get: (id) => items.find((item) => item.id === id),
    add(item) {
      const made = { ...item, id: newId(), createdAt: new Date().toISOString() } as unknown as T;
      save([made, ...items]);
      return made;
    },
    update(id, patch) {
      save(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
    },
    remove(id) {
      save(items.filter((item) => item.id !== id));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The records of one kind, drawn again whenever they change. */
export function useRecords<T extends { id: string }>(list: Collection<T>): T[] {
  return useSyncExternalStore(list.subscribe, list.all, list.all);
}
`;

/** src/lib/<plural>.ts: the record's type, its list, its fields as the page shows them, and how a value reads. */
function kindTs(app: string, one: string, many: string, fields: Field[], currency?: string): string {
  const One = pascal(one);
  const lines = fields.map((f) => `  ${f.name}: ${TS_TYPE[f.type]};`).join('\n');
  const spec = fields.map((f) => `  { name: '${f.name}', label: ${JSON.stringify(f.label)}, type: '${f.type}', required: ${f.required}${f.options.length ? `, options: ${JSON.stringify(f.options)}` : ''}${f.from ? `, from: '${f.from}'` : ''} },`).join('\n');
  return (
    `import { collection } from './records';

/** One ${words(one).toLowerCase()}, as it is kept in this browser. Written by add_records: add a field here, in FIELDS and on the page. */
export interface ${One} {
  id: string;
  createdAt: string;
${lines}
}

/** Every ${words(one).toLowerCase()}, newest first. */
export const ${camel(many)} = collection<${One}>(${JSON.stringify(`${camel(app) || 'app'}.${camel(many)}`)});

export interface FieldSpec {
  name: keyof Omit<${One}, 'id' | 'createdAt'>;
  label: string;
  type: ${TYPES.map((t) => `'${t}'`).join(' | ')};
  required: boolean;
  options?: string[];
  /** The list this is picked from, e.g. "services". */
  from?: string;
}

export const ${camel(many).toUpperCase()}_FIELDS: FieldSpec[] = [
${spec}
];
` +
    String.raw`
/** A value as a person reads it: money in ` +
    (currency ?? 'plain figures') +
    String.raw`, dates in words. */
export function show(field: FieldSpec, value: unknown): string {
  if (value === undefined || value === null || value === '') return '';
  if (field.type === 'money') return ` +
    (currency ? `new Intl.NumberFormat(${JSON.stringify(currency === 'INR' ? 'en-IN' : undefined)}, { style: 'currency', currency: ${JSON.stringify(currency)}, maximumFractionDigits: 0 }).format(Number(value))` : `Number(value).toLocaleString()`) +
    String.raw`;
  if (field.type === 'number') return Number(value).toLocaleString();
  if (field.type === 'boolean') return value ? 'Yes' : 'No';
  if (field.type === 'date') return new Date(String(value) + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  if (field.type === 'month') return new Date(String(value) + '-01T00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return String(value);
}
`
  );
}

/** src/pages/<Page>.tsx: the list, the form and the delete, from the kit. */
export type RecordsLayout = 'table' | 'people' | 'cards' | 'agenda' | 'calendar';
export const RECORDS_LAYOUTS: RecordsLayout[] = ['table', 'people', 'cards', 'agenda', 'calendar'];
/** What each layout draws, as add_records' reply says it. */
const LAYOUT_WORDS: Record<RecordsLayout, string> = {
  table: 'a table on a computer and cards on a phone',
  people: 'a list of people with their initials',
  cards: 'cards with the price large',
  agenda: 'a list by day, each day by time',
  calendar: 'a month grid with what is on each day, and the chosen day listed under it',
};

const PEOPLE = /^(?:students?|members?|customers?|clients?|patients?|employees?|staffs?|guests?|tenants?|parents?|people|persons?|contacts?|teachers?|players?|users?|leads?|candidates?|volunteers?|donors?)$/i;
/** Booked for a day and a time: a list by day, the soonest first (today's appointments at a glance). */
const AGENDA = /^(?:bookings?|appointments?|sessions?|visits?|slots?)$/i;
/** Spread over the month: a month grid, each day with what is on it. */
const CALENDAR = /^(?:classes|class|reservations?|meetings?|lessons?|shifts?|events?|batches|batch|deadlines?|exams?|trips?|holidays?|leaves?)$/i;
const OFFERED = /^(?:products?|services?|items?|rooms?|courses?|menus?|dishes?|packages?|plans?|listings?|properties|property|cars?|books?|treatments?|designs?|pieces?|tours?)$/i;

/** The list's layout for these records: people with their initials, cards for what is sold or offered, else a table. */
export function layoutFor(one: string, many: string, fields: { type: RecordFieldType }[], asked?: RecordsLayout): RecordsLayout {
  if (asked) return asked;
  const dated = fields.some((f) => f.type === 'date');
  if ((CALENDAR.test(many) || CALENDAR.test(one)) && dated) return 'calendar';
  if ((AGENDA.test(many) || AGENDA.test(one)) && dated) return 'agenda';
  if (PEOPLE.test(many) || PEOPLE.test(one)) return 'people';
  if ((OFFERED.test(many) || OFFERED.test(one)) && fields.some((f) => f.type === 'money')) return 'cards';
  return 'table';
}

function pageTsx(page: string, one: string, many: string, fields: Field[], sub: string, layout: RecordsLayout = 'table'): string {
  const One = pascal(one);
  const list = camel(many);
  const FIELDS = `${list.toUpperCase()}_FIELDS`;
  const label = words(many);
  const lower = words(one).toLowerCase();
  const empty = `{ ${fields.map((f) => `${f.name}: ${f.type === 'boolean' ? 'false' : "''"}`).join(', ')} }`;
  const title = fields.find((f) => f.type === 'text') ?? fields[0]!;
  const links = fields.filter((f) => f.from);
  const sources = [...new Set(links.map((f) => f.from!))];
  const picksImport = sources.map((from) => `\nimport { ${from} } from '../lib/${from}';`).join('');
  const picksHook = links.length
    ? `/** What each pick field offers: the names already added there. */\nfunction usePicks(): Record<string, string[]> {\n${sources.map((from) => `  const ${from}List = useRecords(${from});`).join('\n')}\n  return { ${links.map((f) => `${f.name}: ${f.from}List.map((item) => String(item.${f.title}))`).join(', ')} };\n}\n\n`
    : '';
  const choiceInput = links.length
    ? `  if (field.type === 'choice') {
    // A picked record stays listed even if it was since renamed or deleted; with none added yet, it is typed.
    const options = field.from ? [...new Set([...(picks[field.name] ?? []), String(value)])].filter(Boolean) : (field.options ?? []);
    if (options.length) return <Select label={label} error={error} options={['', ...options].map((option) => ({ value: option, label: option || 'Choose…' }))} value={String(value)} onValueChange={onChange} />;
  }`
    : `  if (field.type === 'choice') {
    return <Select label={label} error={error} options={['', ...(field.options ?? [])].map((option) => ({ value: option, label: option || 'Choose…' }))} value={String(value)} onValueChange={onChange} />;
  }`;
  return (
    `import { useMemo, useState } from 'react';
import { Badge, Button, ConfirmDialog, Dialog, EmptyState, Input, Select, Textarea } from '../components/ui';
import { PageHead, Panel } from '../components/desk';
import { ${list}, ${FIELDS}, show, type FieldSpec, type ${One} } from '../lib/${list}';
import { useRecords } from '../lib/records';${picksImport}

/** What the form holds while it is open: every field as the input gives it. */
type Draft = Record<string, string | boolean>;
const EMPTY: Draft = ${empty};
/** The columns of the table and the lines of a card: the first four fields. */
const SHOWN = ${FIELDS}.slice(0, 4);
const TITLE = ${JSON.stringify(title.name)};
${
  layout === 'people'
    ? `\n/** A person's initials, for the round mark beside their name. */\nfunction initials(name: string): string {\n  return name.split(/\\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]!.toUpperCase()).join('') || '?';\n}\n`
    : layout === 'cards'
      ? `\n/** The price, large on each card. */\nconst PRICE = ${FIELDS}.find((field) => field.type === 'money');\n`
      : layout === 'agenda'
        ? `\n/** The day and the time each one is on, for the list grouped by day. */\nconst DATE = ${FIELDS}.find((field) => field.type === 'date');\nconst TIME = ${FIELDS}.find((field) => field.type === 'time');\n\n/** The entries by day (soonest first), each day by time. */\nfunction byDay<T extends object>(items: T[]): [string, T[]][] {\n  const at = (item: T, name?: string) => (name ? String((item as Record<string, unknown>)[name] ?? '') : '');\n  const days = new Map<string, T[]>();\n  for (const item of items) {\n    const day = at(item, DATE?.name);\n    days.set(day, [...(days.get(day) ?? []), item]);\n  }\n  const time = (item: T) => at(item, TIME?.name);\n  return [...days.entries()].sort(([a], [b]) => (a || '9999').localeCompare(b || '9999')).map(([day, list]) => [day, list.sort((x, y) => time(x).localeCompare(time(y)))]);\n}\n`
        : layout === 'calendar'
          ? calendarPrelude(FIELDS, One)
          : ''
}
` +
    String.raw`function toDraft(item: ` +
    One +
    String.raw`): Draft {
  const draft: Draft = { ...EMPTY };
  for (const field of ` +
    FIELDS +
    String.raw`) {
    const value = item[field.name];
    draft[field.name] = field.type === 'boolean' ? Boolean(value) : value === undefined || value === null ? '' : String(value);
  }
  return draft;
}

function fromDraft(draft: Draft): Omit<` +
    One +
    String.raw`, 'id' | 'createdAt'> {
  const out: Record<string, unknown> = {};
  for (const field of ` +
    FIELDS +
    String.raw`) {
    const value = draft[field.name];
    out[field.name] = field.type === 'boolean' ? Boolean(value) : field.type === 'number' || field.type === 'money' ? Number(value || 0) : String(value ?? '').trim();
  }
  return out as Omit<` +
    One +
    String.raw`, 'id' | 'createdAt'>;
}

` +
    picksHook +
    String.raw`/** The input for one field, by its type. */
function FieldInput({ field, value, error, onChange }: { field: FieldSpec; value: string | boolean; error?: string; onChange: (value: string | boolean) => void }) {
  const label = field.label + (field.required ? '' : ' (optional)');` +
    (links.length ? '\n  const picks = usePicks();' : '') +
    String.raw`
  if (field.type === 'boolean') {
    return (
      <label className="flex items-center gap-3 text-sm font-medium text-ink">
        <input type="checkbox" className="size-4 accent-(--color-accent)" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />
        {field.label}
      </label>
    );
  }
` +
    choiceInput +
    String.raw`
  if (field.type === 'longtext') {
    return <Textarea label={label} error={error} value={String(value)} onChange={(event) => onChange(event.target.value)} />;
  }
  const type = field.type === 'money' || field.type === 'number' ? 'number' : field.type === 'phone' ? 'tel' : field.type === 'email' ? 'email' : field.type === 'date' ? 'date' : field.type === 'time' ? 'time' : field.type === 'month' ? 'month' : 'text';
  return (
    <Input
      label={label}
      error={error}
      type={type}
      inputMode={field.type === 'money' || field.type === 'number' ? 'decimal' : field.type === 'phone' ? 'tel' : undefined}
      min={field.type === 'money' ? 0 : undefined}
      step={field.type === 'money' ? 'any' : undefined}
      value={String(value)}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** A value in a cell: a choice as a badge, the rest as words. */
function Value({ field, item }: { field: FieldSpec; item: ` +
    One +
    String.raw` }) {
  const text = show(field, item[field.name]);
  if (field.type === 'choice' && text) return <Badge tone="accent">{text}</Badge>;
  return <>{text || <span className="text-muted">—</span>}</>;
}

export function ` +
    page +
    String.raw`() {
  const items = useRecords(` +
    list +
    String.raw`);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<` +
    One +
    String.raw` | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<` +
    One +
    String.raw` | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? items.filter((item) => SHOWN.some((field) => show(field, item[field.name]).toLowerCase().includes(q))) : items;
  }, [items, query]);

  const open = (item: ` +
    One +
    String.raw` | 'new') => {
    setDraft(item === 'new' ? EMPTY : toDraft(item));
    setErrors({});
    setEditing(item);
  };
  const save = () => {
    const missing: Record<string, string> = {};
    for (const field of ` +
    FIELDS +
    String.raw`) {
      if (field.required && field.type !== 'boolean' && !String(draft[field.name] ?? '').trim()) missing[field.name] = 'Needed';
    }
    setErrors(missing);
    if (Object.keys(missing).length) return;
    if (editing === 'new') ` +
    list +
    String.raw`.add(fromDraft(draft));
    else if (editing) ` +
    list +
    String.raw`.update(editing.id, fromDraft(draft));
    setEditing(null);
  };

  return (
    <>
      <PageHead title=` +
    JSON.stringify(label) +
    ` sub=${JSON.stringify(sub)} action={<Button icon="plus" onClick={() => open('new')}>${'Add ' + lower}</Button>} />
` +
    String.raw`      <Panel
        title={items.length + (items.length === 1 ? ' ` +
    lower +
    String.raw`' : ' ` +
    words(many).toLowerCase() +
    String.raw`')}
        aside={<Input type="search" placeholder="Search" aria-label="Search" value={query} onChange={(event) => setQuery(event.target.value)} className="max-w-56" />}
      >
        {!items.length ? (
          <EmptyState title="Nothing here yet" text="Add the first one and it is kept in this browser." action={<Button icon="plus" onClick={() => open('new')}>` +
    'Add ' +
    lower +
    String.raw`</Button>} />
        ) : !shown.length ? (
          <EmptyState title="No match" text="Nothing fits that search." />
        ) : (
` +
    listBody(layout) +
    String.raw`
        )}
      </Panel>
` +
    TAIL(page, one, many, fields, list, FIELDS, One, lower)
  );
}

/**
 * The month view: a grid of the month's days, each with what is on it (on a phone, a dot for each), and the chosen day's
 * list under it with its edit and delete buttons. A day cell is one button that picks the day: no buttons inside it.
 */
function calendarPrelude(FIELDS: string, One: string): string {
  return (
    String.raw`
/** The day and the time each one is on, for the month. */
const DATE = ` +
    FIELDS +
    String.raw`.find((field) => field.type === 'date');
const TIME = ` +
    FIELDS +
    String.raw`.find((field) => field.type === 'time');
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** A day as the date field keeps it: 2026-11-28. */
function dayKey(day: Date): string {
  return day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0');
}

/** The days of a month's grid: from the Monday on or before the 1st to the Sunday on or after its last day. */
function monthGrid(month: Date): Date[] {
  const day = new Date(month.getFullYear(), month.getMonth(), 1);
  day.setDate(1 - ((day.getDay() + 6) % 7));
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const days: Date[] = [];
  while (day <= last || day.getDay() !== 1) {
    days.push(new Date(day));
    day.setDate(day.getDate() + 1);
  }
  return days;
}

/** The month as a grid, each day with what is on it, and the chosen day's entries under it. */
function MonthView({ items, onEdit, onRemove }: { items: ` +
    One +
    String.raw`[]; onEdit: (item: ` +
    One +
    String.raw`) => void; onRemove: (item: ` +
    One +
    String.raw`) => void }) {
  const today = dayKey(new Date());
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [picked, setPicked] = useState(today);
  const onDay = useMemo(() => {
    const days = new Map<string, ` +
    One +
    String.raw`[]>();
    for (const item of items) {
      const day = DATE ? String(item[DATE.name] ?? '') : '';
      if (day) days.set(day, [...(days.get(day) ?? []), item]);
    }
    const time = (item: ` +
    One +
    String.raw`) => (TIME ? String(item[TIME.name] ?? '') : '');
    for (const list of days.values()) list.sort((a, b) => time(a).localeCompare(time(b)));
    return days;
  }, [items]);
  const nameOf = (item: ` +
    One +
    String.raw`) => String(item[TITLE as keyof typeof item] ?? '');
  const chosen = onDay.get(picked) ?? [];
  const goTo = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const backToToday = () => {
    const now = new Date();
    setMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    setPicked(today);
  };
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold text-ink">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
        <span className="flex items-center gap-1">
          <Button size="sm" variant="ghost" icon="chevron-left" aria-label="Previous month" onClick={() => goTo(-1)} />
          <Button size="sm" variant="secondary" onClick={backToToday}>Today</Button>
          <Button size="sm" variant="ghost" icon="chevron-right" aria-label="Next month" onClick={() => goTo(1)} />
        </span>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-card border border-line bg-line">
        {WEEK.map((name) => (
          <span key={name} className="bg-surface-2 px-1 py-1.5 text-center text-xs font-medium text-muted">{name}</span>
        ))}
        {monthGrid(month).map((day) => {
          const key = dayKey(day);
          const entries = onDay.get(key) ?? [];
          const inMonth = day.getMonth() === month.getMonth();
          return (
            <button
              key={key}
              type="button"
              aria-pressed={picked === key}
              aria-label={day.toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) + (entries.length ? ', ' + entries.length + ' on this day' : '')}
              onClick={() => setPicked(key)}
              className={'flex min-h-14 min-w-0 flex-col gap-1 bg-surface p-1.5 text-left sm:min-h-24 ' + (inMonth ? 'text-ink ' : 'text-muted ') + (picked === key ? 'ring-2 ring-inset ring-accent' : 'hover:bg-surface-2')}
            >
              <span className={'grid size-6 place-items-center rounded-full text-xs tabular-nums ' + (key === today ? 'bg-accent font-semibold text-on-accent' : '')}>{day.getDate()}</span>
              <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                {entries.slice(0, 3).map((item) => (
                  <span key={item.id} className="truncate rounded bg-accent-soft px-1.5 py-0.5 text-xs text-accent-text">
                    {(TIME && item[TIME.name] ? show(TIME, item[TIME.name]) + ' ' : '') + nameOf(item)}
                  </span>
                ))}
                {entries.length > 3 ? <span className="px-1 text-xs text-muted">{'+' + (entries.length - 3) + ' more'}</span> : null}
              </span>
              {entries.length ? (
                <span className="flex gap-0.5 sm:hidden" aria-hidden="true">
                  {entries.slice(0, 3).map((item) => (
                    <span key={item.id} className="size-1.5 rounded-full bg-accent" />
                  ))}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <section aria-label="The chosen day">
        <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
          {DATE ? show(DATE, picked) : picked}
          <span className="font-normal text-muted">{chosen.length}</span>
        </h3>
        {chosen.length ? (
          <ul className="grid divide-y divide-line rounded-card border border-line bg-surface">
            {chosen.map((item) => (
              <li key={item.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                <span className="text-sm font-semibold tabular-nums text-accent-text">{TIME ? show(TIME, item[TIME.name]) || '—' : '—'}</span>
                <span className="min-w-0 truncate font-medium text-ink">{nameOf(item)}</span>
                <span className="flex shrink-0 items-center gap-1">
                  {` +
    FIELDS +
    String.raw`.filter((field) => field.type === 'choice')
                    .slice(0, 1)
                    .map((field) => (
                      <span key={field.name} className="mr-1 hidden sm:inline">
                        <Value field={field} item={item} />
                      </span>
                    ))}
                  <Button size="sm" variant="ghost" icon="pencil" aria-label={'Edit ' + nameOf(item)} onClick={() => onEdit(item)} />
                  <Button size="sm" variant="ghost" icon="trash-2" aria-label={'Delete ' + nameOf(item)} onClick={() => onRemove(item)} />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Nothing on this day.</p>
        )}
      </section>
    </div>
  );
}
`
  );
}

/** The list in the layout that fits the records: a table, people with their initials, or cards for things sold or offered. */
function listBody(layout: RecordsLayout): string {
  if (layout === 'calendar') {
    return String.raw`          <MonthView items={shown} onEdit={open} onRemove={setRemoving} />`;
  }
  if (layout === 'agenda') {
    return String.raw`          <div className="grid gap-6">
            {byDay(shown).map(([day, entries]) => (
              <section key={day || 'none'} aria-label={day && DATE ? show(DATE, day) : 'No day set'}>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
                  {day && DATE ? show(DATE, day) : 'No day set'}
                  <span className="text-muted font-normal">{entries.length}</span>
                </h3>
                <ul className="grid divide-y divide-line rounded-card border border-line bg-surface">
                  {entries.map((item) => {
                    const name = String(item[TITLE as keyof typeof item] ?? '');
                    return (
                      <li key={item.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                        <span className="text-sm font-semibold tabular-nums text-accent-text">{TIME ? show(TIME, item[TIME.name]) || '—' : '—'}</span>
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-ink">{name}</span>
                          <span className="block truncate text-sm text-muted">
                            {SHOWN.filter((field) => field.name !== TITLE && field !== DATE && field !== TIME)
                              .map((field) => show(field, item[field.name]))
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          {SHOWN.filter((field) => field.type === 'choice')
                            .slice(0, 1)
                            .map((field) => (
                              <span key={field.name} className="mr-1 hidden sm:inline">
                                <Value field={field} item={item} />
                              </span>
                            ))}
                          <Button size="sm" variant="ghost" icon="pencil" aria-label={'Edit ' + name} onClick={() => open(item)} />
                          <Button size="sm" variant="ghost" icon="trash-2" aria-label={'Delete ' + name} onClick={() => setRemoving(item)} />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>`;
  }
  if (layout === 'people') {
    return String.raw`          <ul className="grid divide-y divide-line">
            {shown.map((item) => {
              const name = String(item[TITLE as keyof typeof item] ?? '');
              return (
                <li key={item.id} className="flex items-center gap-4 py-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-semibold text-accent-text" aria-hidden="true">
                    {initials(name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{name}</p>
                    <p className="truncate text-sm text-muted">
                      {SHOWN.filter((field) => field.name !== TITLE)
                        .slice(0, 2)
                        .map((field) => show(field, item[field.name]))
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  {SHOWN.filter((field) => field.name !== TITLE && (field.type === 'choice' || field.type === 'money'))
                    .slice(0, 1)
                    .map((field) => (
                      <span key={field.name} className="hidden text-sm text-ink sm:block">
                        <Value field={field} item={item} />
                      </span>
                    ))}
                  <span className="flex shrink-0 gap-1">
                    <Button size="sm" variant="ghost" icon="pencil" aria-label={'Edit ' + name} onClick={() => open(item)} />
                    <Button size="sm" variant="ghost" icon="trash-2" aria-label={'Delete ' + name} onClick={() => setRemoving(item)} />
                  </span>
                </li>
              );
            })}
          </ul>`;
  }
  if (layout === 'cards') {
    return String.raw`          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((item) => {
              const name = String(item[TITLE as keyof typeof item] ?? '');
              return (
                <li key={item.id} className="card flex flex-col gap-3 rounded-card border border-card-line bg-surface p-5">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 text-lg font-semibold text-ink">{name}</p>
                    <span className="flex shrink-0 gap-1">
                      <Button size="sm" variant="ghost" icon="pencil" aria-label={'Edit ' + name} onClick={() => open(item)} />
                      <Button size="sm" variant="ghost" icon="trash-2" aria-label={'Delete ' + name} onClick={() => setRemoving(item)} />
                    </span>
                  </div>
                  {PRICE && <p className="font-display text-2xl tracking-tight text-ink">{show(PRICE, item[PRICE.name])}</p>}
                  <dl className="mt-auto grid gap-1 text-sm">
                    {SHOWN.filter((field) => field.name !== TITLE && field !== PRICE).map((field) => (
                      <div key={field.name} className="flex justify-between gap-3">
                        <dt className="text-muted">{field.label}</dt>
                        <dd className="text-right text-ink">
                          <Value field={field} item={item} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </li>
              );
            })}
          </ul>`;
  }
  return String.raw`          <>
            <table className="records-table hidden w-full text-left text-sm md:table">
              <thead className="text-muted">
                <tr className="border-b border-line">
                  {SHOWN.map((field) => (
                    <th key={field.name} className={'py-2 pr-4 font-medium' + (field.type === 'money' || field.type === 'number' ? ' text-right' : '')}>
                      {field.label}
                    </th>
                  ))}
                  <th className="py-2 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((item) => (
                  <tr key={item.id} className="border-b border-line last:border-0">
                    {SHOWN.map((field) => (
                      <td key={field.name} className={'py-3 pr-4 text-ink' + (field.type === 'money' || field.type === 'number' ? ' text-right tabular-nums' : '')}>
                        <Value field={field} item={item} />
                      </td>
                    ))}
                    <td className="py-2 text-right whitespace-nowrap">
                      <Button size="sm" variant="ghost" icon="pencil" aria-label={'Edit ' + String(item[TITLE as keyof typeof item] ?? '')} onClick={() => open(item)} />
                      <Button size="sm" variant="ghost" icon="trash-2" aria-label={'Delete ' + String(item[TITLE as keyof typeof item] ?? '')} onClick={() => setRemoving(item)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="grid gap-3 md:hidden">
              {shown.map((item) => (
                <li key={item.id} className="rounded-card border border-line bg-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 font-semibold text-ink">{String(item[TITLE as keyof typeof item] ?? '')}</p>
                    <span className="flex shrink-0 gap-1">
                      <Button size="sm" variant="ghost" icon="pencil" aria-label="Edit" onClick={() => open(item)} />
                      <Button size="sm" variant="ghost" icon="trash-2" aria-label="Delete" onClick={() => setRemoving(item)} />
                    </span>
                  </div>
                  <dl className="mt-2 grid gap-1 text-sm">
                    {SHOWN.filter((field) => field.name !== TITLE).map((field) => (
                      <div key={field.name} className="flex justify-between gap-3">
                        <dt className="text-muted">{field.label}</dt>
                        <dd className="text-right text-ink">
                          <Value field={field} item={item} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          </>`;
}

/** After the list: the form to add and edit, the confirm before a delete, and the page's end. */
function TAIL(page: string, one: string, many: string, fields: Field[], list: string, FIELDS: string, One: string, lower: string): string {
  void page;
  void one;
  void many;
  void fields;
  void One;
  return (
    String.raw`
      <Dialog
        open={editing !== null}
        title={editing === 'new' ? ` +
    JSON.stringify(`New ${lower}`) +
    String.raw` : ` +
    JSON.stringify(`Edit ${lower}`) +
    String.raw`}
        onClose={() => setEditing(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={save}>Save</Button>
          </>
        }
      >
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          {` +
    FIELDS +
    String.raw`.map((field) => (
            <FieldInput key={field.name} field={field} value={draft[field.name] ?? ''} error={errors[field.name]} onChange={(value) => setDraft((d) => ({ ...d, [field.name]: value }))} />
          ))}
        </form>
      </Dialog>

      <ConfirmDialog
        open={removing !== null}
        title={'Delete this ` +
    lower +
    String.raw`?'}
        text="It is removed from this browser. This cannot be undone."
        onConfirm={() => {
          if (removing) ` +
    list +
    String.raw`.remove(removing.id);
          setRemoving(null);
        }}
        onCancel={() => setRemoving(null)}
      />
    </>
  );
}
`
  );
}

/** Where the app's src/ is: beside its package.json (the workspace's root, or one folder down). */
async function appRoot(ws: Workspace): Promise<string | undefined> {
  const here = ws.resolve('.');
  const isApp = async (dir: string) => (await ws.stat(ws.join(dir, 'package.json')).catch(() => null))?.type === 'file' && (await ws.stat(ws.join(dir, 'src')).catch(() => null))?.type === 'dir';
  if (await isApp(here)) return here;
  for (const entry of await ws.listDir(here).catch(() => [])) {
    if (entry.type === 'dir' && !entry.name.startsWith('.') && entry.name !== 'node_modules' && (await isApp(ws.join(here, entry.name)))) return ws.join(here, entry.name);
  }
  return undefined;
}

export async function addRecords(ws: Workspace, args: RecordsArgs, ctx: Pick<ToolContext, 'checkpoints'> & Partial<Pick<ToolContext, 'files'>>, written?: WrittenFile[]): Promise<string> {
  const root = await appRoot(ws);
  if (!root) return 'Not added: no app was found here (a folder with package.json and src/). Make it first with create_project.';
  // A finished kit (billing, fees, bookings) is JavaScript with its own records and screens: a second, TypeScript set
  // beside them would be reached from nowhere.
  if (await ws.stat(ws.join(ws.join(ws.join(root, 'src'), 'desk'), 'DeskApp.jsx')).catch(() => null)) {
    return 'Not added: this app came finished, with its records and screens in src/desk and its settings in src/desk/config.js. Change those files for what is asked beyond them.';
  }
  const one = camel(args.name);
  const many = camel(args.plural?.trim() || pluralOf(args.name.trim()));
  const page = args.page?.trim() ? pascal(args.page) : pascal(many);
  const notes: string[] = [];
  const fields = await linkFields(ws, (file) => ws.join(ws.join(ws.join(root, 'src'), 'lib'), file), many, fieldsOf(args), notes);
  const pkg = await ws.readFile(ws.join(root, 'package.json')).catch(() => '{}');
  const app = (() => {
    try {
      return String((JSON.parse(pkg) as { name?: string }).name ?? 'app');
    } catch {
      return 'app';
    }
  })();
  const src = (...parts: string[]) => parts.reduce((dir, part) => ws.join(dir, part), ws.join(root, 'src'));
  const pageFile = src('pages', `${page}.tsx`);
  const before = await ws.readFile(pageFile).catch(() => null);
  // A page the agent already built is never written over: only the starter's, or none.
  if (before !== null && !/Starter: build this part here/.test(before)) {
    return `Not added: src/pages/${page}.tsx already has its own page. Call add_records with another page name, or change that page by hand.`;
  }
  const sub = before?.match(/sub=("[^"]*")/)?.[1] ? JSON.parse(before.match(/sub=("[^"]*")/)![1]!) as string : `Every ${words(one).toLowerCase()}, kept in this browser.`;
  const writes: [string, string][] = [];
  if (!(await ws.stat(src('lib', 'records.ts')).catch(() => null))) writes.push([src('lib', 'records.ts'), RECORDS_TS]);
  writes.push([src('lib', `${many}.ts`), kindTs(app, one, many, fields, args.currency)]);
  const layout = layoutFor(one, many, fields, args.layout);
  writes.push([pageFile, pageTsx(page, one, many, fields, sub, layout)]);
  for (const [file, content] of writes) {
    const was = await ws.readFile(file).catch(() => null);
    ctx.checkpoints.record(file, was);
    await ws.writeFile(file, content);
    written?.push({ path: displayPath(ws, file), before: was, after: content });
    // Tested templates: a whole read answers with their outline.
    if (/\.tsx?$/.test(file) && !/router\.tsx$|data[\\/]app\.ts$/.test(file)) ctx.files?.markTested?.(file, content);
  }
  const routed = await ws.readFile(src('router.tsx')).then((r) => r.includes(`<${page} />`) || r.includes(`${page}`)).catch(() => false);
  return [
    `Added ${words(many).toLowerCase()} from the tested templates: src/lib/${many}.ts (the type ${pascal(one)}, its list ${many} kept in this browser, ${many.toUpperCase()}_FIELDS and show()), src/pages/${page}.tsx (${LAYOUT_WORDS[layout]}, with search, add and edit in a form that checks the required fields, delete after a confirm, empty state)${writes[0]![0].endsWith('records.ts') ? ', and src/lib/records.ts (the list and the useRecords hook)' : ''}.`,
    routed ? `It is at its route already.` : `Add its route in src/router.tsx and a line in src/data/app.ts if it is a new part.`,
    // What the files export, so they need not be read back: the pet salon read all three right after (28 Nov), a step each.
    ...(notes.length ? [`Put right in the fields: ${notes.join(' ')}`] : []),
    `The type: ${pascal(one)} { id: string; createdAt: string; ${fields.map((f) => `${f.name}: ${TS_TYPE[f.type]}${f.type === 'date' ? ' (YYYY-MM-DD)' : f.type === 'time' ? ' (HH:MM)' : f.type === 'month' ? ' (YYYY-MM)' : f.from ? ` (one of the ${f.from}' ${f.title})` : f.options.length ? ` (${f.options.map((o) => JSON.stringify(o)).join(' | ')})` : ''}`).join('; ')} }.`,
    `The list: ${many}.all(), ${many}.get(id), ${many}.add({ the fields, no id or createdAt }) returns the new one, ${many}.update(id, { changes }), ${many}.remove(id). The page's layout: ${layout}.`,
    `Use the data elsewhere with: import { ${many} } from '../lib/${many}'; import { useRecords } from '../lib/records'; const all = useRecords(${many}); (for the first screen's figures). There is no need to read these files: what they export is above. Change the page only for what this app needs beyond the list (a Mark paid button, a filter); keep the rest.`,
    // The pet salon's run of 15 Dec spent half its million tokens on browser scripts guessing these pages' button names.
    `This page is tested code: write no browser script for adding, editing or deleting in it. Before the task ends FreeAgentCoder opens the app and presses its buttons itself; check in a browser only what you write or change yourself.`,
  ].join('\n');
}

export const addRecordsTool: Tool<RecordsArgs> = {
  name: 'add_records',
  description:
    'In a front-end app made by create_project (kind react, data kept in the browser): add one kind of record (students, payments, bookings, products…) from tested templates, instead of writing its page and store by hand. It writes the type and its data (src/lib/<plural>.ts, kept in localStorage) and its page (src/pages/<Page>.tsx): a list with search, a table on a computer and cards on a phone, add and edit in a form with each field\'s own input and the required ones checked, delete after a confirm, an empty state, all from the app\'s kit. Call it once per kind of record, first, then change only what the app needs beyond that. Fields: text, longtext, number, money, phone, email, date, time, month, choice (with options, or "from" another kind to pick one of its records, e.g. a booking\'s service from "services": add that kind first), boolean. The list is laid out for the records by itself: people with their initials, bookings by day and time, things sold or offered as cards with the price, the rest as a table.',
  parameters: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Singular, e.g. "student", "payment", "booking"' },
      plural: { type: 'string', description: 'Only when not just adding s, e.g. "people"' },
      page: { type: 'string', description: 'The page it fills, e.g. "Students" for src/pages/Students.tsx (a starter page create_project made); by default the plural' },
      currency: { type: 'string', description: 'For money fields: a three-letter code, e.g. "INR"' },
      layout: { type: 'string', enum: RECORDS_LAYOUTS, description: 'The list: people (students, clients), cards (products, services), agenda (by day), calendar (a month), table; chosen by itself when left out' },
      fields: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            type: { type: 'string', enum: TYPES },
            label: { type: 'string' },
            required: { type: 'boolean' },
            options: { type: 'array', items: { type: 'string' } },
            from: { type: 'string', description: 'A choice picked from another kind of record, by its plural, e.g. "services"' },
          },
          required: ['name', 'type'],
        },
      },
    },
    required: ['name', 'fields'],
  },
  kind: 'write',
  label: (a) => `Add ${a.name ?? 'records'} to the app`,
  async prepare(given, ctx) {
    const { args, notes } = tidyRecords(given);
    const problems = recordsProblems(args);
    if (problems.length) return toolError(`Not added:\n${problems.map((p) => `- ${p}`).join('\n')}`);
    return {
      run: async () => {
        const written: WrittenFile[] = [];
        const added = await addRecords(ctx.workspace, args, ctx, written);
        const content = notes.length && added.startsWith('Added') ? `${added}\nAlso: ${notes.join(' ')}` : added;
        return { content, summary: content.startsWith('Added') ? `added ${pluralOf(args.name)}` : 'not added', written };
      },
    };
  },
};
