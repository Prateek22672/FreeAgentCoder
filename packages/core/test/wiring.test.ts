import { describe, expect, it } from 'vitest';
import { MemoryWorkspace } from '../src/workspace/memory';
import { componentsIn, propsLine, usagesOf, wiringIssues, wiringNote } from '../src/util/wiring';
import { microCompact } from '../src/agent/context';
import type { Message } from '../src/types';

// The shape of a tester's jewellery desk (22 Nov): screens written first, App.jsx last, with other names.
const DESK = `export default function BillingDesk({
  items = [],
  cart = [],
  setCart,
  onCompleteSale,
  notify
}) {
  const checkout = () => {
    onCompleteSale({ lines: cart });
    notify('Sale saved');
  };
  return <button onClick={checkout}>Complete Sale</button>;
}
`;
const LOGS = `export default function ActivityLogsView({ logs = [], onClear }) {
  return <div>{logs.map((l) => <p key={l.id}>{l.text}</p>)}<button onClick={onClear}>Clear</button></div>;
}
`;
const APP = `import React, { useState } from 'react';
import BillingDesk from './components/BillingDesk';
import ActivityLogsView from './components/ActivityLogsView';

export default function App() {
  const [orders, setOrders] = useState([]);
  return (
    <main>
      <BillingDesk
        items={[]}
        cart={[]}
        setCart={() => {}}
        orders={orders}
        setOrders={setOrders}
        notify={(m) => alert(m)}
      />
      <ActivityLogsView activity={[]} onClear={() => setOrders([])} />
    </main>
  );
}
`;

describe('components and the places that draw them, checked against each other', () => {
  it('reads what a component takes and what it calls without a check', () => {
    const [desk] = componentsIn(DESK);
    expect(desk!.name).toBe('BillingDesk');
    expect(desk!.props.map((p) => p.name)).toEqual(['items', 'cart', 'setCart', 'onCompleteSale', 'notify']);
    expect([...desk!.actions.keys()]).toEqual(['onCompleteSale', 'notify']);
    expect(desk!.defaultExport).toBe(true);
    // Guarded, defaulted or optional-called props are not required.
    const [safe] = componentsIn('export function Row({ onPick, onDrop = () => {}, onMove }) { onPick?.(1); if (onMove) onMove(); onDrop(); return <li /> }');
    expect([...safe!.actions.keys()]).toEqual([]);
    // props as one object.
    const [whole] = componentsIn('const Card = (props) => <div onClick={props.onOpen}>{props.title}</div>;');
    expect(whole!.props.map((p) => p.name)).toEqual(['onOpen', 'title']);
    expect(whole!.actions.get('onOpen')?.kind).toBe('handler');
  });

  it('reads what each place gives, past arrow functions and JSX inside props', () => {
    const uses = usagesOf(APP, 'BillingDesk');
    expect([...uses[0]!.given]).toEqual(['items', 'cart', 'setCart', 'orders', 'setOrders', 'notify']);
    expect(usagesOf('<Modal title="Hi" icon={<Star size={3} />} {...rest}>x</Modal>', 'Modal')[0]).toMatchObject({ spread: true });
    expect([...usagesOf("<Note text={'It\\'s > fine'} onSave={() => a > b} />", 'Note')[0]!.given]).toEqual(['text', 'onSave']);
  });

  it('names what is never given, what is never read, and where', async () => {
    const ws = new MemoryWorkspace({ 'package.json': '{}', 'src/App.jsx': APP, 'src/components/BillingDesk.jsx': DESK, 'src/components/ActivityLogsView.jsx': LOGS });
    const issues = await wiringIssues(ws);
    expect(issues).toHaveLength(2);
    expect(issues[0]!.message).toContain('<BillingDesk> in src/App.jsx (line 9) is never given onCompleteSale, which src/components/BillingDesk.jsx calls (line 9)');
    expect(issues[0]!.message).toContain('is given orders, setOrders, which BillingDesk.jsx never reads');
    expect(issues[1]!.message).toContain('is given activity, which ActivityLogsView.jsx never reads; ActivityLogsView.jsx reads logs, never given (so it stays at its default)');
  });

  it('says so the moment either side is written, and nothing once they agree', async () => {
    const ws = new MemoryWorkspace({ 'package.json': '{}', 'src/App.jsx': APP, 'src/components/BillingDesk.jsx': DESK, 'src/components/ActivityLogsView.jsx': LOGS });
    // Writing the parent: both mismatches.
    expect(await wiringNote(ws, ws.resolve('src/App.jsx'), APP)).toMatch(/^\nNot wired:[\s\S]*<BillingDesk>[\s\S]*<ActivityLogsView>/);
    // Writing a screen: the places that draw it.
    const desk = await wiringNote(ws, ws.resolve('src/components/BillingDesk.jsx'), DESK);
    expect(desk).toContain('<BillingDesk> in src/App.jsx');
    expect(desk).not.toContain('ActivityLogsView');
    // Fixed: nothing said.
    const fixed = APP.replace('orders={orders}\n        setOrders={setOrders}', 'onCompleteSale={(o) => setOrders([o])}').replace('activity={[]}', 'logs={[]}');
    expect(await wiringNote(ws, ws.resolve('src/App.jsx'), fixed)).toBe('');
  });

  it('keeps what a component takes in the history after its text has gone', () => {
    const line = propsLine('src/components/BillingDesk.jsx', DESK);
    expect(line).toBe('\nProps of BillingDesk: items, cart, setCart, onCompleteSale(), notify().');
    const messages: Message[] = [{ role: 'tool', name: 'write_file', toolCallId: 't0', content: `Created src/components/BillingDesk.jsx (480 lines). ${'x'.repeat(300)}${line}` }];
    for (let i = 1; i <= 7; i++) messages.push({ role: 'tool', name: 'read_file', toolCallId: `t${i}`, content: 'y'.repeat(300) });
    microCompact(messages);
    expect(messages[0]!.content).toBe('[Earlier write_file output removed to save context. Run the tool again if you need it.] Props of BillingDesk: items, cart, setCart, onCompleteSale(), notify().');
  });
});
