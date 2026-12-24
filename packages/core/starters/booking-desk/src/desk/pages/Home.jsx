import { useState } from 'react';
import { DESK } from '../config.js';
import { desk, useDesk } from '../store.js';
import { money } from '../format.js';
import BookingForm, { blankBooking } from '../BookingForm.jsx';
import { dayName } from '../BookingRow.jsx';

/** The front page a customer sees: what is offered and a form to book. */
export default function Home() {
  const { services } = useDesk();
  const [booked, setBooked] = useState(null);

  return (
    <div className="desk-home">
      <header className="desk-home-head">
        <strong>{DESK.name}</strong>
        <a className="btn" href="#/today">
          Staff desk
        </a>
      </header>

      <section className="desk-hero">
        <h1>{DESK.headline}</h1>
        <p>
          {DESK.intro} Open {DESK.open} to {DESK.close}.
        </p>
        <a className="btn primary" href="#/book" onClick={(e) => { e.preventDefault(); document.getElementById('book').scrollIntoView({ behavior: 'smooth' }); }}>
          Book a visit
        </a>
      </section>

      <section className="grid">
        {services.map((s) => (
          <div className="card stack" key={s.id}>
            <h3>{s.name}</h3>
            <p>
              <strong>{money(s.price)}</strong> <small>· {s.minutes} min</small>
            </p>
          </div>
        ))}
      </section>

      <section className="card stack" id="book">
        <h2>Book a visit</h2>
        {booked ? (
          <>
            <p className="note" role="status">
              Booked: {booked.service} on {dayName(booked.date)} at {booked.time}. See you, {booked.name}!
            </p>
            <div className="actions">
              <button type="button" onClick={() => setBooked(null)}>
                Book another
              </button>
            </div>
          </>
        ) : (
          <BookingForm
            start={blankBooking()}
            label="Book"
            onSave={(fields) => {
              const result = desk.saveBooking(fields, undefined, true);
              if (result.booking) setBooked(result.booking);
              return result;
            }}
          />
        )}
      </section>
    </div>
  );
}
