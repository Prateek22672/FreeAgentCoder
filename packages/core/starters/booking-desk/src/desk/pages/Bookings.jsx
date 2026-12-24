import { useState } from 'react';
import { dayKey } from '../booking.js';
import { desk, useDesk } from '../store.js';
import BookingForm, { blankBooking } from '../BookingForm.jsx';
import BookingRow from '../BookingRow.jsx';
import { Icon } from '../icons.jsx';

const VIEWS = ['Upcoming', 'Past', 'Cancelled'];

/** Every booking: add, change, mark done or cancel (asked first), and find one. */
export default function Bookings() {
  const { bookings } = useDesk();
  const [form, setForm] = useState(() => (window.location.hash.includes('?new') ? blankBooking() : null));
  const [view, setView] = useState('Upcoming');
  const [query, setQuery] = useState('');

  const today = dayKey();
  const wanted = query.trim().toLowerCase();
  const inView = (b) => (view === 'Cancelled' ? b.status === 'cancelled' : b.status !== 'cancelled' && (view === 'Upcoming' ? b.date >= today : b.date < today));
  const order = (a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
  const shown = bookings.filter((b) => inView(b) && `${b.name} ${b.phone} ${b.extra} ${b.service}`.toLowerCase().includes(wanted)).sort((a, b) => (view === 'Upcoming' ? order(a, b) : order(b, a)));

  return (
    <>
      <header className="head">
        <div>
          <h1>Bookings</h1>
          <p>Every appointment, soonest first.</p>
        </div>
        <button type="button" className="primary" onClick={() => setForm(blankBooking())}>
          <Icon name="plus" size={16} />
          New booking
        </button>
      </header>

      {form && (
        <section className="card stack">
          <h2>{form.id ? 'Change the booking' : 'New booking'}</h2>
          <BookingForm
            key={form.id ?? 'new'}
            start={form}
            label={form.id ? 'Save changes' : 'Book it'}
            onCancel={() => setForm(null)}
            onSave={(fields) => {
              const result = desk.saveBooking(fields, form.id);
              if (!result.problem) setForm(null);
              return result;
            }}
          />
        </section>
      )}

      <section className="card stack">
        <input type="search" aria-label="Search bookings" placeholder="Search by name, phone or service" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="desk-chips" role="group" aria-label="Which bookings">
          {VIEWS.map((v) => (
            <button type="button" key={v} className={view === v ? 'on' : undefined} aria-pressed={view === v} onClick={() => setView(v)}>
              {v}
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="empty">No bookings here.</p>
        ) : (
          <div className="list">
            {shown.map((b) => (
              <BookingRow key={b.id} booking={b} showDay onEdit={(x) => setForm({ ...x })} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
