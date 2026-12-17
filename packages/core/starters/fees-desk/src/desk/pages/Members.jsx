import { useState } from 'react';
import { DESK } from '../config.js';
import { monthKey, owedMonths } from '../fees.js';
import { desk, useDesk } from '../store.js';
import { money } from '../format.js';
import Chips from '../Chips.jsx';
import { Icon } from '../icons.jsx';

const BLANK = { name: '', group: '', phone: '', fee: DESK.fee ? String(DESK.fee) : '', joined: monthKey(), active: true };

function MemberForm({ start, label, onSave, onCancel }) {
  const [form, setForm] = useState(start);
  const [problem, setProblem] = useState('');
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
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
          <input required value={form.name} onChange={set('name')} />
        </label>
        <label>
          {DESK.group}
          <input value={form.group} onChange={set('group')} />
        </label>
        <label>
          Phone
          <input type="tel" inputMode="tel" value={form.phone} onChange={set('phone')} />
        </label>
        <label>
          Monthly fee
          <input type="number" min="1" step="0.01" inputMode="decimal" required value={form.fee} onChange={set('fee')} />
        </label>
        <label>
          Joined
          <input type="month" required value={form.joined} onChange={set('joined')} />
        </label>
        <label>
          Status
          <select value={form.active ? 'yes' : 'no'} onChange={(e) => setForm({ ...form, active: e.target.value === 'yes' })}>
            <option value="yes">Active</option>
            <option value="no">Left</option>
          </select>
        </label>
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

/** Everyone on the list: add, change or remove them, and see at once who owes. */
export default function Members() {
  const { members, payments } = useDesk();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');

  const wanted = query.trim().toLowerCase();
  const shown = members.filter((m) => (!group || m.group === group) && `${m.name} ${m.group} ${m.phone}`.toLowerCase().includes(wanted));
  const owedBy = (member) => owedMonths(member, payments, monthKey()).reduce((n, x) => n + x.left, 0);

  return (
    <>
      <header className="head">
        <div>
          <h1>{DESK.many}</h1>
          <p>
            {members.filter((m) => m.active).length} active, {members.length} in all.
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
            start={BLANK}
            label="Add"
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
        <input type="search" aria-label="Search" placeholder={`Search by name, ${DESK.group.toLowerCase()} or phone`} value={query} onChange={(e) => setQuery(e.target.value)} />
        <Chips items={members.map((m) => ({ category: m.group }))} chosen={group} onChoose={setGroup} />
        {shown.length === 0 ? (
          <p className="empty">{members.length ? 'No one matches that.' : `No ${DESK.many.toLowerCase()} yet. Add the first one.`}</p>
        ) : (
          <table className="desk-cards">
            <thead>
              <tr>
                <th>Name</th>
                <th>{DESK.group}</th>
                <th>Phone</th>
                <th className="num">Fee</th>
                <th>Owes</th>
                <th>
                  <span className="sr-only">Change</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) =>
                editing === m.id ? (
                  <tr key={m.id}>
                    <td colSpan={6}>
                      <MemberForm
                        start={{ ...m, fee: String(m.fee) }}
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
                ) : (
                  <tr key={m.id}>
                    <td>
                      <strong>{m.name}</strong> {!m.active && <span className="badge">Left</span>}
                    </td>
                    <td data-label={DESK.group}>{m.group || <small>None</small>}</td>
                    <td data-label="Phone">{m.phone || <small>None</small>}</td>
                    <td className="num" data-label="Fee">
                      {money(m.fee)}
                    </td>
                    <td data-label="Owes">{m.active && owedBy(m) > 0 ? <span className="badge warn">{money(owedBy(m))}</span> : <span className="badge good">Nothing</span>}</td>
                    <td>
                      <div className="desk-row-actions">
                        <button type="button" onClick={() => setEditing(m.id)}>
                          <Icon name="edit" size={16} />
                          Edit
                        </button>
                        <button type="button" className="quiet" onClick={() => window.confirm(`Remove ${m.name} and their payments?`) && desk.removeMember(m.id)}>
                          <Icon name="close" size={16} />
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
