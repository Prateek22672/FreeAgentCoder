import { describe, expect, it } from 'vitest';
import { envNote, keysRead } from '../src/util/envKeys';
import { MemoryWorkspace } from '../src/workspace/memory';

describe('keys the code reads that .env.example does not list (the desk upgrade, 28 Nov)', () => {
  it('reads VITE_ and process.env keys, leaving the tools own out', () => {
    expect(keysRead("const id = import.meta.env.VITE_EMAILJS_SERVICE_ID; if (import.meta.env.DEV) {} const p = process.env.PORT; const k = process.env.RESEND_API_KEY;")).toEqual(['VITE_EMAILJS_SERVICE_ID', 'RESEND_API_KEY']);
  });

  it('says so right after the write, once, and is quiet once they are listed', async () => {
    const ws = new MemoryWorkspace({
      'package.json': '{}',
      'src/lib/email.ts': 'export const service = import.meta.env.VITE_EMAILJS_SERVICE_ID;\nexport const key = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;\n',
    });
    const note = await envNote(ws, ['/src/lib/email.ts']);
    expect(note).toContain('VITE_EMAILJS_SERVICE_ID, VITE_EMAILJS_PUBLIC_KEY');
    expect(note).toContain('Add .env.example now');
    expect(await envNote(ws, ['/src/lib/email.ts'])).toBeUndefined();
    await ws.writeFile('/.env.example', '# EmailJS dashboard, Account\nVITE_EMAILJS_SERVICE_ID=\nVITE_EMAILJS_PUBLIC_KEY=\n');
    await ws.writeFile('/src/lib/email.ts', 'export const service = import.meta.env.VITE_EMAILJS_SERVICE_ID;\nexport const key = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;\nexport const t = 1;\n');
    expect(await envNote(ws, ['/src/lib/email.ts'])).toBeUndefined();
  });
});
