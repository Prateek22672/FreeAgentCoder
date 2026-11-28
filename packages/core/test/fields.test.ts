import { describe, expect, it } from 'vitest';
import { MemoryWorkspace } from '../src/workspace/memory';
import { fieldIssues, fieldsNote } from '../src/util/fields';

describe('one field under two names (a tester\'s jewellery desk, 22 Nov: every invoice said "Cash")', () => {
  it('names both, where each is read and where each is set', async () => {
    const ws = new MemoryWorkspace({
      'src/lib/storage.js': "export const demo = [{ id: 'A1', paymentMethod: 'UPI', total: 100 }];\n",
      'src/components/BillingDesk.jsx': 'export function save(paymentMode, total) {\n  const order = {\n    total,\n    paymentMode,\n  };\n  return order;\n}\nexport const Row = ({ order }) => <td>{order.paymentMode}</td>;\n',
      'src/lib/pdf.js': 'export function draw(invoice) {\n  return `Paid by ${invoice.paymentMethod}`;\n}\n',
    });
    const issues = await fieldIssues(ws);
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toContain('One field under two names');
    expect(issues[0]!.message).toContain('paymentMethod is read in src/lib/pdf.js (line 2), set in src/lib/storage.js (line 1)');
    expect(issues[0]!.message).toContain('paymentMode is read in src/components/BillingDesk.jsx (line 8), set in src/components/BillingDesk.jsx (line 4)');
  });

  it('says nothing when the names differ in more than a word that means the same', async () => {
    const ws = new MemoryWorkspace({
      'src/a.js': 'export const f = (o) => o.paymentMethod + o.paymentStatus + o.customerName + o.storeName;\n',
    });
    expect(await fieldIssues(ws)).toEqual([]);
  });
});

describe('a field under two names is said right after the write (the desk upgrade, 28 Nov)', () => {
  it('speaks after a write that touches the field, at most twice, and not after writes elsewhere', async () => {
    const ws = new MemoryWorkspace({
      'package.json': '{}',
      'src/store.js': 'export function refund(r) {\n  return { refundAmount: r.total };\n}\nexport const show = (x) => x.refundAmount;\n',
      'src/pages/Returns.jsx': 'export const Total = ({ r }) => <b>{r.refundTotal}</b>;\nexport function save(r) {\n  r.refundTotal = 5;\n}\n',
      'src/pages/About.jsx': 'export const About = () => <p>About</p>;\n',
    });
    const note = await fieldsNote(ws, ['/src/pages/Returns.jsx']);
    expect(note).toContain('One field under two names');
    expect(note).toContain('refundTotal');
    expect(await fieldsNote(ws, ['/src/pages/About.jsx'])).toBeUndefined();
    expect(await fieldsNote(ws, ['/src/store.js'])).toContain('refundAmount');
    // Said twice: the agent has heard it.
    expect(await fieldsNote(ws, ['/src/pages/Returns.jsx'])).toBeUndefined();
  });
});
