import { useState } from 'react';
import { DESK } from '../config.js';
import { returnable, unitRefund } from '../billing.js';
import { desk, useDesk } from '../store.js';
import { money, when } from '../format.js';
import { Icon } from '../icons.jsx';

/** Returns: find the invoice, bring back some of its items (never more than were sold), restock and refund. */
export default function Returns() {
  const { invoices, returns } = useDesk();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState(null);
  const [wanted, setWanted] = useState({});
  const [method, setMethod] = useState(DESK.refunds[0]);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState(null);

  const asked = query.trim().toLowerCase();
  const digits = asked.replace(/\D/g, '');
  const found = asked
    ? invoices.filter(
        (inv) => inv.number.toLowerCase().includes(asked) || inv.customer.name.toLowerCase().includes(asked) || (digits.length >= 3 && inv.customer.phone.replace(/\D/g, '').includes(digits)),
      )
    : invoices.slice(0, 5);
  const invoice = invoices.find((inv) => inv.id === chosen);
  const lines = invoice ? returnable(invoice, returns) : [];
  const refund = invoice ? lines.reduce((n, line) => n + unitRefund(invoice, line) * (Number(wanted[line.itemId]) || 0), 0) : 0;

  const choose = (id) => {
    setChosen(id);
    setWanted({});
    setProblem('');
    setDone(null);
  };
  const save = () => {
    const result = desk.saveReturn({ invoiceId: invoice.id, wanted: Object.entries(wanted).map(([itemId, qty]) => ({ itemId, qty: Number(qty) || 0 })), method, reason });
    if (result.problem) {
      setProblem(result.problem);
      return;
    }
    setDone(result.record);
    setWanted({});
    setReason('');
    setProblem('');
  };

  return (
    <>
      <header className="head">
        <div>
          <h1>Returns</h1>
          <p>Find the invoice, choose what comes back, and record the refund.</p>
        </div>
      </header>

      {done && (
        <div className="note" role="status">
          Return {done.id} saved: {done.lines.map((l) => `${l.name} x ${l.qty}`).join(', ')} back in stock, refund {money(done.amount)} by {done.method}.
        </div>
      )}

      <div className="split">
        <section className="card stack" aria-label="Return">
          {!invoice ? (
            <p className="empty">Choose an invoice to return items from.</p>
          ) : (
            <>
              <h2>
                {invoice.number} · {invoice.customer.name || 'Walk-in'}
              </h2>
              <p>
                <small>
                  {when(invoice.at)} · {money(invoice.total)} by {invoice.payment}
                </small>
              </p>
              <table className="desk-cards">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="num">Sold</th>
                    <th className="num">Returned</th>
                    <th>Coming back</th>
                    <th className="num">Refund</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <tr key={line.itemId}>
                      <td>{line.name}</td>
                      <td className="num" data-label="Sold">{line.qty}</td>
                      <td className="num" data-label="Returned">{line.returned}</td>
                      <td data-label="Coming back">
                        {line.left > 0 ? (
                          <label>
                            <span className="sr-only">Return how many {line.name}</span>
                            <input type="number" min="0" max={line.left} step="1" inputMode="numeric" value={wanted[line.itemId] ?? ''} placeholder="0" onChange={(e) => setWanted({ ...wanted, [line.itemId]: e.target.value })} />
                          </label>
                        ) : (
                          <span className="badge">All returned</span>
                        )}
                      </td>
                      <td className="num" data-label="Refund">{money(unitRefund(invoice, line) * (Number(wanted[line.itemId]) || 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="fields">
                <label>
                  Refund by
                  <select value={method} onChange={(e) => setMethod(e.target.value)}>
                    {DESK.refunds.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Reason (optional)
                  <input value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
              </div>
              <div className="total">
                <span>Refund</span>
                <span>{money(refund)}</span>
              </div>
              {problem && (
                <p className="desk-problem" role="alert">
                  {problem}
                </p>
              )}
              <div className="actions">
                <button type="button" className="primary" onClick={save} disabled={lines.every((line) => line.left < 1)}>
                  <Icon name="undo" size={16} />
                  Save return
                </button>
                <button type="button" className="quiet" onClick={() => choose(null)}>
                  Another invoice
                </button>
              </div>
            </>
          )}
        </section>

        <aside className="card stack" aria-label="Find the invoice">
          <h2>Find the invoice</h2>
          <input type="search" aria-label="Invoice number, name or phone" placeholder="Invoice number, name or phone" value={query} onChange={(e) => setQuery(e.target.value)} />
          {found.length === 0 ? (
            <p className="empty">{invoices.length ? 'No invoice matches that.' : 'No invoices yet.'}</p>
          ) : (
            <div className="list">
              {found.slice(0, 8).map((inv) => (
                <div className="row" key={inv.id}>
                  <div className="grow">
                    <strong>{inv.number}</strong>
                    <div>
                      <small>
                        {inv.customer.name || 'Walk-in'} · {money(inv.total)}
                      </small>
                    </div>
                  </div>
                  <button type="button" className={inv.id === chosen ? 'primary' : undefined} onClick={() => choose(inv.id)}>
                    {inv.id === chosen ? 'Chosen' : 'Choose'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {returns.length > 0 && (
        <section className="card stack">
          <h2>Past returns</h2>
          <table className="desk-cards">
            <thead>
              <tr>
                <th>Return</th>
                <th>Invoice</th>
                <th>Items</th>
                <th className="num">Refund</th>
                <th>By</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {returns.map((r) => (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td data-label="Invoice">{r.invoiceNumber}</td>
                  <td data-label="Items">{r.lines.map((l) => `${l.name} x ${l.qty}`).join(', ')}</td>
                  <td className="num" data-label="Refund">{money(r.amount)}</td>
                  <td data-label="By">{r.method}</td>
                  <td data-label="Date">{when(r.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
