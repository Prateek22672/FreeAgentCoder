import { useState } from 'react';
import { useDesk } from '../store.js';
import { when } from '../format.js';

const KINDS = [
  { id: 'all', label: 'Everything' },
  { id: 'sale', label: 'Sales', tag: 'Sale', badge: 'good' },
  { id: 'stock', label: 'Stock changes', tag: 'Stock', badge: '' },
  { id: 'return', label: 'Returns', tag: 'Return', badge: 'warn' },
  { id: 'item', label: 'Items and prices', tag: 'Item', badge: '' },
];

/** Every sale, stock change, return and item change, newest first. */
export default function Activity() {
  const { log } = useDesk();
  const [kind, setKind] = useState('all');
  const shown = kind === 'all' ? log : log.filter((entry) => entry.kind === kind);

  return (
    <>
      <header className="head">
        <div>
          <h1>Activity log</h1>
          <p>Every sale, stock change and return, as it happened.</p>
        </div>
        <label>
          Show
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
      </header>

      <section className="card">
        {shown.length === 0 ? (
          <p className="empty">{log.length ? 'Nothing of this kind yet.' : 'Nothing has happened yet. Sales, stock changes and returns will show here.'}</p>
        ) : (
          <div className="list">
            {shown.slice(0, 300).map((entry) => {
              const k = KINDS.find((x) => x.id === entry.kind);
              return (
                <div className="row" key={entry.id}>
                  <span className={`badge ${k?.badge ?? ''}`}>{k?.tag ?? entry.kind}</span>
                  <span className="grow">{entry.text}</span>
                  <small>{when(entry.at)}</small>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
