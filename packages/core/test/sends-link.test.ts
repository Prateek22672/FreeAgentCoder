import { describe, expect, it } from 'vitest';
import { asksToEmail, sendsLinkNote } from '../src/util/sendsLink';
import { MemoryWorkspace } from '../src/workspace/memory';

const DESK =
  "Invoices: a list of saved invoices with a WhatsApp share button and a button that emails the invoice to the customer's email address. Front end only, saved in the browser.";

describe('a mailto: link written for a request to email something (the desk upgrade, three runs on 28 Nov)', () => {
  it('knows a request to email someone from one that only shows an address', () => {
    expect(asksToEmail(DESK)).toBe(true);
    expect(asksToEmail('Send a payment reminder email to each parent who owes fees')).toBe(true);
    expect(asksToEmail('A portfolio with my email and a contact section')).toBe(false);
    expect(asksToEmail('Email the invoice with a mailto link that opens their mail app')).toBe(false);
    expect(asksToEmail(undefined)).toBe(false);
  });

  it('says once that a mailto: link sends nothing, and how to send it', async () => {
    const ws = new MemoryWorkspace({
      '/desk/src/pages/Invoices.tsx': 'const send = (inv) => { window.location.href = `mailto:${inv.customerEmail}?subject=Invoice`; };\n',
      '/desk/src/pages/Returns.tsx': 'const help = "mailto:shop@example.com";\n',
    });
    const note = await sendsLinkNote(ws, [ws.resolve('desk/src/pages/Invoices.tsx')], DESK);
    expect(note).toMatch(/mailto: link, which only opens the person's own email app/);
    expect(note).toContain('VITE_EMAILJS_PUBLIC_KEY');
    expect(note).toContain('.env.example');
    // Once per project.
    expect(await sendsLinkNote(ws, [ws.resolve('desk/src/pages/Returns.tsx')], DESK)).toBeUndefined();
  });

  it('says nothing when the email already goes through a service', async () => {
    const ws = new MemoryWorkspace({
      '/src/email.ts': "import emailjs from '@emailjs/browser';\nconst fallback = 'mailto:' + to;\nconst key = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;\n",
    });
    expect(await sendsLinkNote(ws, [ws.resolve('src/email.ts')], DESK)).toBeUndefined();
  });

  it('says nothing for a request that does not ask to email anyone', async () => {
    const ws = new MemoryWorkspace({ '/src/Contact.tsx': '<a href="mailto:me@example.com">Email me</a>\n' });
    expect(await sendsLinkNote(ws, [ws.resolve('src/Contact.tsx')], 'A portfolio with my projects and a contact link')).toBeUndefined();
  });
});
