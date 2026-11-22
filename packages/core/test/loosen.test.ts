import { describe, expect, it } from 'vitest';
import { MemoryWorkspace } from '../src/workspace/memory';
import { hidesErrors } from '../src/util/loosen';

const TSCONFIG = '{\n  "compilerOptions": {\n    "strict": true,\n    "verbatimModuleSyntax": true,\n    "paths": { "@/*": ["./src/*"] }\n  },\n  "include": ["src"]\n}\n';

describe('a change that hides an error instead of fixing it (sixth pet salon release check, 22 Nov)', () => {
  it('refuses loosening the type check once, and lets the same change through when sent again', async () => {
    const ws = new MemoryWorkspace({ 'tsconfig.app.json': TSCONFIG });
    const abs = ws.resolve('tsconfig.app.json');
    const loose = TSCONFIG.replace('"verbatimModuleSyntax": true', '"verbatimModuleSyntax": false').replace('"@/*": ["./src/*"]', '"@/*": ["./src/*"], "*": ["./*"]');
    const said = await hidesErrors(ws, abs, 'tsconfig.app.json', TSCONFIG, loose);
    expect(said).toContain('turns verbatimModuleSyntax off and adds a "*" path');
    expect(said).toContain('diagnose lists every error');
    expect(await hidesErrors(ws, abs, 'tsconfig.app.json', TSCONFIG, loose)).toBeUndefined();
    // A change that loosens nothing is never stopped.
    expect(await hidesErrors(ws, abs, 'tsconfig.app.json', TSCONFIG, TSCONFIG.replace('"include": ["src"]', '"include": ["src", "tests"]'))).toBeUndefined();
  });

  it('refuses catch-all and shadowing declarations, never asset ones', async () => {
    const ws = new MemoryWorkspace({ 'node_modules/react-router/package.json': '{}', 'src/main.tsx': '' });
    const abs = ws.resolve('src/global.d.ts');
    expect(await hidesErrors(ws, abs, 'src/global.d.ts', undefined, "declare module '*';\n")).toContain('catch-all module "*"');
    expect(await hidesErrors(ws, abs, 'src/global.d.ts', undefined, "declare module 'react-router' {\n  export const Link: any;\n}\n")).toContain('"react-router", a package that has its own types');
    expect(await hidesErrors(ws, abs, 'src/global.d.ts', undefined, "declare module './components/ui' {}\n")).toContain("the app's own module");
    expect(await hidesErrors(ws, abs, 'src/global.d.ts', undefined, "declare module '*.svg' {\n  const src: string;\n  export default src;\n}\n")).toBeUndefined();
  });

  it("refuses @ts-nocheck anywhere, and any or @ts-ignore added to the kit's own files", async () => {
    const ws = new MemoryWorkspace({});
    expect(await hidesErrors(ws, ws.resolve('src/pages/Home.tsx'), 'src/pages/Home.tsx', 'export const a = 1;\n', '// @ts-nocheck\nexport const a = 1;\n')).toContain('@ts-nocheck');
    const kit = 'export function Button(props: ButtonProps) {}\n';
    expect(await hidesErrors(ws, ws.resolve('src/components/ui.tsx'), 'src/components/ui.tsx', kit, kit.replace('ButtonProps', 'any'))).toContain("weakens the kit's types");
    // In the app's own files, any is the model's business.
    expect(await hidesErrors(ws, ws.resolve('src/pages/Home.tsx'), 'src/pages/Home.tsx', kit, kit.replace('ButtonProps', 'any'))).toBeUndefined();
  });
});
