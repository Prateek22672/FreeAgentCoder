import { useState } from 'react';
import { DESK } from '../config.js';
import { checkedIn, dayKey, dayName, isActive, isDay, planEnd, planLength, statusOf } from '../plans.js';
import { desk, planNamed, useDesk } from '../store.js';
import { money } from '../format.js';
import Chips from '../Chips.jsx';
import { Icon } from '../icons.jsx';

const show = (day) => dayName(day, DESK.locale);

/** Name, phone, plan and the day it starts; the end is worked out from the plan, and shown as it changes. */
function MemberForm({ start, label, adding, onSave, onCancel }) {
  const [form, setForm] = useState(start);
  const [problem, setProblem] = useState('');
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const plan = planNamed(form.plan);
  const ends = plan && isDay(form.start) ? planEnd(form.start, plan) : '';
  const submit = (e) => {
    e.preventDefault();
    const result = onSave(form);
    if (result.problem) setProblem(result.problem);
  };
  return (
    <form className="stack" onSubmit={submit}>
      <div className="fields">
        <label>
          Name
          <input required value={form.name} onChange={set('name')} autoComplete="off" />
        </label>
        <label>
          Phone
          <input type="tel" inputMode="tel" value={form.phone} onChange={set('phone')} autoComplete="off" />
        </label>
        <label>
          Plan
          <select value={form.plan} onChange={set('plan')}>
            {DESK.plans.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name} · {money(p.price)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {adding ? 'Starts on' : 'Plan started on'}
          <input type="date" required value={form.start} onChange={set('start')} />
        </label>
        <label>
          Plan ends on
          <output>
            <strong>{ends ? show(ends) : 'Choose the start day'}</strong>
          </output>
          {plan && <small>{planLength(plan)} from the start, worked out</small>}
        </label>
        {adding && (
          <label>
            Paid by
            <select value={form.method} onChange={set('method')}>
              {DESK.payments.map((p) => (
                <option key={p}>{p}</option>
              ))}
              <option value="">Not paid yet</option>
            </select>
          </label>
        )}
      </div>
      {problem && (
        <p className="desk-problem" role="alert">
          {problem}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="primary">
          {label}
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Everyone on the list: add, change or remove them, check them in, and see at once whose plan runs out. */
export default function Members() {
  const { members, checkins } = useDesk();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState('');
  const [plan, setPlan] = useState('');
  const [problem, setProblem] = useState('');
  const today = dayKey();

  const wanted = query.trim().toLowerCase();
  const digits = wanted.replace(/\D/g, '');
  const shown = members.filter((m) => (!plan || m.plan === plan) && (`${m.name} ${m.plan}`.toLowerCase().includes(wanted) || (digits.length >= 3 && m.phone.replace(/\D/g, '').includes(digits))));
  const active = members.filter((m) => isActive(m, today)).length;
  const blank = { name: '', phone: '', plan: DESK.plans[0]?.name ?? '', start: today, method: DESK.payments[0] ?? '' };

  const checkIn = (m) => {
    const result = desk.checkIn(m.id);
    setProblem(result.problem ?? '');
  };

  return (
    <>
      <header className="head">
        <div>
          <h1>{DESK.many}</h1>
          <p>
            {active} active, {members.length} in all.
          </p>
        </div>
        {!adding && (
          <button type="button" className="primary" onClick={() => setAdding(true)}>
            <Icon name="plus" size={16} />
            Add {DESK.one.toLowerCase()}
          </button>
        )}
      </header>

      {adding && (
        <section className="card stack">
          <h2>New {DESK.one.toLowerCase()}</h2>
          <MemberForm
            start={blank}
            label={`Add ${DESK.one.toLowerCase()}`}
            adding
            onCancel={() => setAdding(false)}
            onSave={(form) => {
              const result = desk.saveMember(form);
              if (!result.problem) setAdding(false);
              return result;
            }}
          />
        </section>
      )}

      <section className="card stack">
        <input type="search" aria-label="Search" placeholder="Search by name, plan or phone" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Chips items={members.map((m) => ({ category: m.plan }))} chosen={plan} onChoose={setPlan} />
        {problem && (
          <p className="desk-problem" role="alert">
            {problem}
          </p>
        )}
        {shown.length === 0 ? (
          <p className="empty">{members.length ? 'No one matches that.' : `No ${DESK.many.toLowerCase()} yet. Add the first one.`}</p>
        ) : (
          <table className="desk-cards">
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Plan</th>
                <th>Ends</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => {
                if (editing === m.id) {
                  return (
                    <tr key={m.id}>
                      <td colSpan={6}>
                        <MemberForm
                          start={{ name: m.name, phone: m.phone, plan: planNamed(m.plan) ? m.plan : (DESK.plans[0]?.name ?? ''), start: m.start }}
                          label="Save changes"
                          onCancel={() => setEditing(null)}
                          onSave={(form) => {
                            const result = desk.saveMember(form, m.id);
                            if (!result.problem) setEditing(null);
                            return result;
                          }}
                        />
                      </td>
                    </tr>
                  );
                }
                const status = statusOf(m, today, DESK.remindDays);
                return (
                  <tr key={m.id}>
                    <td>
                      <strong>{m.name}</strong>
                    </td>
                    <td data-label="Phone">{m.phone || <small>None</small>}</td>
                    <td data-label="Plan">{m.plan}</td>
                    <td data-label="Ends">{show(m.end)}</td>
                    <td data-label="Status">
                      <span className={`badge ${status.tone}`}>{status.label}</span>
                    </td>
                    <td>
                      <div className="desk-row-actions">
                        {checkedIn(checkins, m.id, today) ? (
                          <span className="badge good" style={{ alignSelf: 'center' }}>
                            In today
                          </span>
                        ) : status.key === 'ended' ? (
                          <a className="btn primary" href={`#/renewals/${m.id}`} aria-label={`Renew ${m.name}`}>
                            <Icon name="calendar" size={16} />
                            Renew
                          </a>
                        ) : (
                          <button type="button" className="primary" onClick={() => checkIn(m)} aria-label={`Check in ${m.name}`}>
                            <Icon name="check" size={16} />
                            Check in
                          </button>
                        )}
                        <button type="button" onClick={() => setEditing(m.id)} aria-label={`Edit ${m.name}`}>
                          <Icon name="edit" size={16} />
                          Edit
                        </button>
                        <button type="button" className="quiet" onClick={() => window.confirm(`Remove ${m.name}, with their payments and check-ins?`) && desk.removeMember(m.id)} aria-label={`Remove ${m.name}`}>
                          <Icon name="close" size={16} />
                          Remove
                        </button>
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
