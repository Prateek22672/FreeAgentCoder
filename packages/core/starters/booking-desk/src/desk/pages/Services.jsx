import { useState } from 'react';
import { desk, useDesk } from '../store.js';
import { money } from '../format.js';
import { Icon } from '../icons.jsx';

const BLANK = { name: '', price: '', minutes: '30' };

function ServiceForm({ start, label, onSave, onCancel }) {
  const [form, setForm] = useState(start);
  const [problem, setProblem] = useState('');
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    const result = onSave(form);
    setProblem(result.problem ?? '');
  };
  return (
    <form className="stack" onSubmit={submit}>
      <div className="fields">
        <label>
          Service
          <input required value={form.name} onChange={set('name')} />
        </label>
        <label>
          Price
          <input type="number" min="0" step="0.01" inputMode="decimal" required value={form.price} onChange={set('price')} />
        </label>
        <label>
          Minutes
          <input type="number" min="5" step="5" inputMode="numeric" required value={form.minutes} onChange={set('minutes')} />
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
          Close
        </button>
      </div>
    </form>
  );
}

/** What is offered, at what price and how long it takes. The booking form and the front page read this list. */
export default function Services() {
  const { services } = useDesk();
  const [editing, setEditing] = useState(null);

  return (
    <>
      <header className="head">
        <div>
          <h1>Services</h1>
          <p>What you offer, the price and the time it takes.</p>
        </div>
        <button type="button" className="primary" onClick={() => setEditing('new')}>
          <Icon name="plus" size={16} />
          Add service
        </button>
      </header>

      {editing === 'new' && (
        <section className="card stack">
          <h2>New service</h2>
          <ServiceForm
            start={BLANK}
            label="Add"
            onCancel={() => setEditing(null)}
            onSave={(form) => {
              const result = desk.saveService(form);
              if (!result.problem) setEditing(null);
              return result;
            }}
          />
        </section>
      )}

      <div className="grid">
        {services.map((s) =>
          editing === s.id ? (
            <section className="card stack" key={s.id}>
              <ServiceForm
                start={{ name: s.name, price: String(s.price), minutes: String(s.minutes) }}
                label="Save"
                onCancel={() => setEditing(null)}
                onSave={(form) => {
                  const result = desk.saveService(form, s.id);
                  if (!result.problem) setEditing(null);
                  return result;
                }}
              />
            </section>
          ) : (
            <section className="card stack" key={s.id}>
              <h3>{s.name}</h3>
              <p>
                <strong>{money(s.price)}</strong> <small>· {s.minutes} min</small>
              </p>
              <div className="actions">
                <button type="button" onClick={() => setEditing(s.id)}>
                  <Icon name="edit" size={16} />
                  Edit
                </button>
                <button type="button" className="quiet" onClick={() => window.confirm(`Remove ${s.name}? Bookings already made keep it.`) && desk.removeService(s.id)}>
                  <Icon name="close" size={16} />
                  Remove
                </button>
              </div>
            </section>
          ),
        )}
      </div>
    </>
  );
}
