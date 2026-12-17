import { useState } from 'react';
import { DESK } from '../config.js';
import { addMonths, feeFor, monthKey, monthName, monthSummary, paidFor, round } from '../fees.js';
import { desk, useDesk } from '../store.js';
import { money } from '../format.js';
import { Icon } from '../icons.jsx';

/** One month: who has paid, who is due, and recording what comes in (all of it, or part). */
export default function Fees() {
  const { members, payments } = useDesk();
  const [month, setMonth] = useState(monthKey);
  const [method, setMethod] = useState(DESK.payments[0]);
  const [part, setPart] = useState({});
  const [problem, setProblem] = useState('');

  const figures = monthSummary(members, payments, month);
  // Someone who has left stays in the months they paid for.
  const billed = members.filter((m) => m.joined <= month && (m.active || paidFor(payments, m.id, month) > 0));
  const pay = (member, left) => {
    const typed = part[member.id];
    const result = desk.pay(member.id, month, typed ? Number(typed) : left, method);
    setProblem(result.problem ?? '');
    if (!result.problem) setPart({ ...part, [member.id]: '' });
  };

  return (
    <>
      <header className="head">
        <div>
          <h1>Fees</h1>
          <p>
            {money(figures.collected)} collected, {money(figures.due)} still due.
          </p>
        </div>
        <div className="actions">
          <button type="button" className="quiet" aria-label="Month before" onClick={() => setMonth(addMonths(month, -1))}>
            ‹
          </button>
          <strong className="desk-month">{monthName(month, DESK.locale)}</strong>
          <button type="button" className="quiet" aria-label="Month after" onClick={() => setMonth(addMonths(month, 1))}>
            ›
          </button>
        </div>
      </header>

      <section className="card stack">
        <label className="desk-method">
          Money received by
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            {DESK.payments.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        {problem && (
          <p className="desk-problem" role="alert">
            {problem}
          </p>
        )}
        {billed.length === 0 ? (
          <p className="empty">No one had joined by this month.</p>
        ) : (
          <table className="desk-cards">
            <thead>
              <tr>
                <th>Name</th>
                <th className="num">Fee</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Record</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {billed.map((m) => {
                const paid = paidFor(payments, m.id, month);
                const fee = feeFor(m, month);
                const left = round(fee - paid);
                return (
                  <tr key={m.id}>
                    <td>
                      <strong>{m.name}</strong> <small>{m.group}</small>
                    </td>
                    <td className="num" data-label="Fee">
                      {money(fee)}
                    </td>
                    <td data-label="Status">
                      {left <= 0 ? <span className="badge good">Paid</span> : <span className="badge warn">{paid > 0 ? `${money(left)} left` : 'Due'}</span>}
                    </td>
                    <td>
                      <div className="desk-row-actions">
                        {left > 0 && (
                          <>
                            <input type="number" min="1" max={left} step="0.01" inputMode="decimal" className="desk-amount" aria-label={`Amount from ${m.name}`} placeholder={String(left)} value={part[m.id] ?? ''} onChange={(e) => setPart({ ...part, [m.id]: e.target.value })} />
                            <button type="button" className="primary" onClick={() => pay(m, left)}>
                              <Icon name="check" size={16} />
                              Mark paid
                            </button>
                          </>
                        )}
                        {paid > 0 && (
                          <button type="button" className="quiet" onClick={() => desk.unpay(m.id, month)}>
                            <Icon name="undo" size={16} />
                            Undo
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
