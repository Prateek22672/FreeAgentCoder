import { useState } from 'react';
import { DESK } from '../config.js';
import { customers } from '../booking.js';
import { useDesk } from '../store.js';
import { money } from '../format.js';
import { dayName } from '../BookingRow.jsx';

/** Everyone who has booked, from the bookings themselves: visits, money spent and the latest day. */
export default function Customers() {
  const { bookings } = useDesk();
  const [query, setQuery] = useState('');
  const all = customers(bookings);
  const wanted = query.trim().toLowerCase();
  const shown = all.filter((c) => `${c.name} ${c.phone} ${c.extra}`.toLowerCase().includes(wanted));

  return (
    <>
      <header className="head">
        <div>
          <h1>Customers</h1>
          <p>{all.length} so far.</p>
        </div>
      </header>

      <section className="card stack">
        <input type="search" aria-label="Search customers" placeholder="Search by name or phone" value={query} onChange={(e) => setQuery(e.target.value)} />
        {shown.length === 0 ? (
          <p className="empty">No customers yet. They appear here when they book.</p>
        ) : (
          <table className="desk-cards">
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th className="num">Visits</th>
                <th className="num">Spent</th>
                <th>Latest</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.key}>
                  <td>
                    <strong>{c.name}</strong> {DESK.extra && c.extra && <small>· {c.extra}</small>}
                  </td>
                  <td data-label="Phone">{c.phone || <small>None</small>}</td>
                  <td className="num" data-label="Visits">
                    {c.visits}
                  </td>
                  <td className="num" data-label="Spent">
                    {money(c.spent)}
                  </td>
                  <td data-label="Latest">{dayName(c.last)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
