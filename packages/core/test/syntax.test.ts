import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { syntaxBroken, syntaxError } from '../src/util/syntax';

const here = (name: string) => path.join(__dirname, 'fixtures', 'syntax', name);

describe('a change that would not parse', () => {
    it('reads modern TS, TSX and JSX in .js files without complaint', () => {
        expect(syntaxError(here('a.ts'), 'type P = { id: string };\nexport const x = { id: "1" } satisfies P;\nexport async function f<T>(v: T) { await using _ = { [Symbol.asyncDispose]: async () => {} }; return v; }\n')).toBeUndefined();
        expect(syntaxError(here('App.tsx'), 'export default function App() { return <main className="p-6">{[1, 2].map((n) => <p key={n}>{n}</p>)}</main>; }\n')).toBeUndefined();
        expect(syntaxError(here('legacy.js'), 'export const Hi = () => <h1>Hi</h1>;\n')).toBeUndefined();
    });

    it('refuses an edit that breaks a clean file, naming the line', () => {
        const before = 'export function total(items) {\n  return items.reduce((s, i) => s + i.price, 0);\n}\n';
        const after = 'export function total(items) {\n  return items.reduce((s, i) => s + i.price, 0;\n}\n';
        expect(syntaxBroken(here('cart.js'), before, after, 'src/cart.js')).toMatch(/^Not changed: src\/cart\.js would not parse after this change \(line 2: /);
        expect(syntaxBroken(here('cart.js'), before, before.replace('0)', '1)'))).toBeUndefined();
    });

    it('refuses a new file that does not parse, but lets an already broken file be fixed step by step', () => {
        expect(syntaxBroken(here('new.ts'), undefined, 'export const a = ;\n')).toMatch(/would not parse/);
        expect(syntaxBroken(here('half.ts'), 'export const a = ;\n', 'export const a = ;\nexport const b = 2;\n')).toBeUndefined();
    });

    it('leaves other files alone, and lets the same content through when it is sent again', () => {
        expect(syntaxBroken(here('notes.md'), 'a', '((')).toBeUndefined();
        expect(syntaxBroken(here('types.d.ts'), undefined, 'declare const ;')).toBeUndefined();
        expect(syntaxBroken(here('again.js'), undefined, 'const = ;')).toMatch(/would not parse/);
        expect(syntaxBroken(here('again.js'), undefined, 'const = ;')).toBeUndefined();
    });
});

describe('what is left to the compiler', () => {
    it('does not refuse scope rules a parser cannot judge well: a name declared twice, overloads, merging', () => {
        expect(syntaxError(here('dup.js'), 'const value = 1;\nconst value = 1;\n')).toBeUndefined();
        expect(syntaxError(here('over.ts'), 'export function f(a: string): string;\nexport function f(a: number): number;\nexport function f(a: any) { return a; }\ninterface Box { a: 1 }\ninterface Box { b: 2 }\n')).toBeUndefined();
    });

    it('still refuses a JSX tag that is never closed', () => {
        expect(syntaxError(here('Card.tsx'), 'export const Card = () => <div><span>hi</div>;\n')).toMatch(/^line 1: /);
    });
});
