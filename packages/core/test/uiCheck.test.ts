import { describe, expect, it } from 'vitest';
import { uiMistakes } from '../src/node/uiCheck';
import { previewOf, thingOf } from '../src/design/appLook';

describe('the UI baseline check', () => {
  it('flags what a phone or a screen reader trips on', () => {
    expect(uiMistakes('<div className="flex h-screen">')).toEqual(['h-screen']);
    expect(uiMistakes('<div className="min-h-screen">')).toEqual(['h-screen']);
    expect(uiMistakes('<button onClick={close}><svg viewBox="0 0 24 24"><path d="M1 1"/></svg></button>')).toEqual(['icon-button']);
    expect(uiMistakes('<button onClick={remove}><Trash2 size={16} /></button>')).toEqual(['icon-button']);
    expect(uiMistakes('<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" />')).toEqual(['input-label']);
    expect(uiMistakes('<input onPaste={(e) => e.preventDefault()} aria-label="Code" />')).toEqual(['paste']);
    expect(uiMistakes('<div className="transition-[width] duration-300">')).toEqual(['layout-animation']);
    expect(uiMistakes('<div className="fixed z-[999]">')).toEqual(['z-index']);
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
    const preview = previewOf('Notes App', 'Write and keep your notes', true);
    expect(preview.figures[0]!.label).toBe('Notes');
    expect(preview.list[0]).toBe('A new note added');
    expect(JSON.stringify(preview)).not.toMatch(/1,284|312|86%/);
  });
});
