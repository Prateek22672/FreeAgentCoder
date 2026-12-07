import { describe, expect, it } from 'vitest';
import { parseLoose, validateArgs } from '../src/tools/schema';

describe('arguments a model sent as text', () => {
    it('reads JSON the way models write it inside a string', () => {
        expect(parseLoose('[{"layout": "title", "title": "A",},]').value).toEqual([{ layout: 'title', title: 'A' }]);
        expect(parseLoose("[{'layout': 'kpis', 'light': True, 'note': None}]").value).toEqual([{ layout: 'kpis', light: true, note: null }]);
        expect(parseLoose('```json\n[{"text": "line one\nline two", "q": "it' + '\\' + "'" + 's"}]\n```').value).toEqual([{ text: 'line one\nline two', q: "it's" }]);
        expect(parseLoose('{"title": "Person A said "buy""}').error).toBeDefined();
    });

    it('turns slides sent as a string into the array, and says plainly when the text cannot be read', () => {
        const schema = { type: 'object', properties: { slides: { type: 'array', items: { type: 'object', properties: { layout: { type: 'string' } } } } }, required: ['slides'] } as const;
        expect(validateArgs(schema as never, { slides: '[{"layout": "title",}]' }).value).toEqual({ slides: [{ layout: 'title' }] });
        const cut = validateArgs(schema as never, { slides: '[{"layout": "title", "title": "A' });
        expect(cut.errors[0]).toMatch(/should be an array itself, not text/);
        expect(cut.errors[0]).toMatch(/cut off before its end/);
    });
});

describe("a model's own call markup inside a value", () => {
    const schema = { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path'] };
    it('takes the tag for this very key off, so the read finds the file', () => {
        expect(validateArgs(schema as never, { path: '<parameter name="path">client/src/components/AuthProvider.tsx' }).value).toEqual({ path: 'client/src/components/AuthProvider.tsx' });
        expect(validateArgs(schema as never, { path: '<parameter name="path">src/app.ts</parameter>' }).value).toEqual({ path: 'src/app.ts' });
    });
    it('leaves text that only mentions such a tag, and a tag for another key', () => {
        const page = 'Docs: <parameter name="path"> marks a value.';
        expect(validateArgs(schema as never, { path: 'a.md', content: page }).value).toEqual({ path: 'a.md', content: page });
        expect(validateArgs(schema as never, { path: '<parameter name="file">x.ts' }).value).toEqual({ path: '<parameter name="file">x.ts' });
    });
});
