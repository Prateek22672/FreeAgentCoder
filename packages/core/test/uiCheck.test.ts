import { describe, expect, it } from 'vitest';
import { uiCheck, uiMistakeLines, uiMistakes } from '../src/node/uiCheck';
import { MemoryWorkspace } from '../src/workspace/memory';
import { previewOf, thingOf } from '../src/design/appLook';

describe('the UI baseline check', () => {
  it('names every line a mistake is on, so one edit fixes a file (22 Nov: 40 steps, one line each)', async () => {
    const page = ['<form>', '  <input placeholder="Name" />', '  <input placeholder="Phone" />', '  <button onClick={close}><X /></button>', '  <input aria-label="Email" />', '  <button onClick={drop}><Trash /></button>', '</form>'].join('\n');
    expect(uiMistakeLines(page)).toEqual({ 'icon-button': [4, 6], 'input-label': [2, 3] });
    const ws = new MemoryWorkspace({ 'src/Form.jsx': page });
    const [problem] = await uiCheck(ws, { dir: ws.root, name: '.' }, [ws.resolve('src/Form.jsx')]);
    expect(problem!.line).toBe(2);
    expect(problem!.message).toContain('(lines 2, 3)');
    expect(problem!.message).toContain('(lines 4, 6)');
    expect(problem!.message).toContain('in one edit_file call with edits');
  });

  it('flags what a phone or a screen reader trips on', () => {
    expect(uiMistakes('<div className="flex h-screen">')).toEqual(['h-screen']);
    expect(uiMistakes('<div className="min-h-screen">')).toEqual(['h-screen']);
    expect(uiMistakes('<button onClick={close}><svg viewBox="0 0 24 24"><path d="M1 1"/></svg></button>')).toEqual(['icon-button']);
    expect(uiMistakes('<button onClick={remove}><Trash2 size={16} /></button>')).toEqual(['icon-button']);
    expect(uiMistakes('<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" />')).toEqual(['input-label']);
    expect(uiMistakes('<input onPaste={(e) => e.preventDefault()} aria-label="Code" />')).toEqual(['paste']);
    expect(uiMistakes('<div className="transition-[width] duration-300">')).toEqual(['layout-animation']);
    expect(uiMistakes('<div className="fixed z-[999]">')).toEqual(['z-index']);
    // From Vercel's Web Interface Guidelines' anti-patterns.
    expect(uiMistakes('<span className="transition-all duration-200">')).toEqual(['transition-all']);
    expect(uiMistakes('<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />')).toEqual(['no-zoom']);
    expect(uiMistakes('<div className="card" onClick={() => open(item.id)}>{item.name}</div>')).toEqual(['div-button']);
    expect(uiMistakes('<button className="rounded px-3 outline-none">Save</button>')).toEqual(['outline-none']);
  });

  it('lets the right versions of those through', () => {
    expect(uiMistakes('<span className="transition-transform translate-x-5">')).toEqual([]);
    expect(uiMistakes('<meta name="viewport" content="width=device-width, initial-scale=1.0" />')).toEqual([]);
    expect(uiMistakes('<div className="fixed inset-0 bg-ink/40" onClick={close} />')).toEqual([]);
    expect(uiMistakes('<div role="button" tabIndex={0} onClick={go} onKeyDown={key}>Go</div>')).toEqual([]);
    expect(uiMistakes('<button className="outline-none focus-visible:outline-2 focus-visible:outline-accent">Save</button>')).toEqual([]);
    expect(uiMistakes('<label className="rounded focus-within:outline-2"><span>Where</span><input aria-label="Where" className="bg-transparent focus:outline-none" /></label>')).toEqual([]);
  });

  it('leaves the right way alone', () => {
    expect(uiMistakes('<div className="flex min-h-dvh">')).toEqual([]);
    expect(uiMistakes('<button aria-label="Close" onClick={close}><svg viewBox="0 0 24 24" /></button>')).toEqual([]);
    expect(uiMistakes('<button onClick={save}><svg /> Save</button>')).toEqual([]);
    expect(uiMistakes('<label>Name <input value={name} /></label>')).toEqual([]);
    expect(uiMistakes('<label htmlFor="email">Email</label><input id="email" type="email" />')).toEqual([]);
    expect(uiMistakes('<input type="checkbox" checked={on} />')).toEqual([]);
    expect(uiMistakes('<input {...rest} />')).toEqual([]);
    expect(uiMistakes('<div className="transition-transform z-50 h-screen-safe">')).toEqual([]);
  });
});

describe("the hero's drawing of the app", () => {
  it('uses what the app keeps, not one sample for every app', () => {
    expect(thingOf('Notes App', 'Write and keep your notes')).toEqual({ one: 'note', many: 'notes' });
    expect(thingOf('Habit Tracker', 'Build better days')).toEqual({ one: 'habit', many: 'habits' });
    expect(thingOf('Pantry', 'Track your groceries and what runs out')).toEqual({ one: 'grocery', many: 'groceries' });
    expect(thingOf('Recipe Box', 'Cook more at home')).toEqual({ one: 'recipe', many: 'recipes' });
    expect(thingOf('My App', '')).toEqual({ one: 'item', many: 'items' });
    // 21 Nov kit gallery: a money tracker read "Items" and a task board took its brand name.
    expect(thingOf('Vault', 'A personal money tracker with budgets, goals and spending')).toEqual({ one: 'budget', many: 'budgets' });
    expect(thingOf('Taskbloom', 'A project and task board for small teams')).toEqual({ one: 'task', many: 'tasks' });
    expect(thingOf('Ledgerly', 'Track invoices, expenses and cash flow for a small accounting firm')).toEqual({ one: 'invoice', many: 'invoices' });
    expect(thingOf('Mint', 'A money tracker for students')).toEqual({ one: 'item', many: 'items' });
    const preview = previewOf('Notes App', 'Write and keep your notes', true);
    expect(preview.figures[0]!.label).toBe('Notes');
    expect(preview.list[0]).toBe('A new note added');
    expect(JSON.stringify(preview)).not.toMatch(/1,284|312|86%/);
  });
});
