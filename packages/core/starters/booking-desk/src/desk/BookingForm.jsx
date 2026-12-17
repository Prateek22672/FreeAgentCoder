import { useState } from 'react';
import { DESK } from './config.js';
import { dayKey } from './booking.js';
import { useDesk } from './store.js';
import { money } from './format.js';

export const blankBooking = () => ({ name: '', phone: '', extra: '', note: '', serviceId: '', date: dayKey(), time: '' });

/** The one booking form: the desk uses it to add and change, the front page for a customer to book. */
export default function BookingForm({ start, label, onSave, onCancel }) {
  const { services } = useDesk();
  const [form, setForm] = useState(start);
  const [problem, setProblem] = useState('');
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    const result = onSave(form);
    setProblem(result?.problem ?? '');
  };
  return (
    <form className="stack" onSubmit={submit}>
      <div className="fields">
        <label>
          Name
          <input required autoComplete="name" value={form.name} onChange={set('name')} />
        </label>
        <label>
          Phone
          <input type="tel" inputMode="tel" autoComplete="tel" required value={form.phone} onChange={set('phone')} />
        </label>
        {DESK.extra && (
          <label>
            {DESK.extra}
            <input value={form.extra} onChange={set('extra')} />
          </label>
        )}
        <label>
          Service
          <select required value={form.serviceId} onChange={set('serviceId')}>
            <option value="">Choose one</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {money(s.price)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Day
          <input type="date" required value={form.date} onChange={set('date')} />
        </label>
        <label>
          Time
          <input type="time" required min={DESK.open} max={DESK.close} step="900" value={form.time} onChange={set('time')} />
        </label>
        <label>
          Note (optional)
          <input value={form.note} onChange={set('note')} />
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
        {onCancel && (
          <button type="button" className="quiet" onClick={onCancel}>
            Close
          </button>
        )}
      </div>
    </form>
  );
}
