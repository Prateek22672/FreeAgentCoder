import { DESK } from './config.js';
import { desk } from './store.js';
import { money, phoneDigits } from './format.js';
import { Icon } from './icons.jsx';

const dayName = (day) => new Date(`${day}T00:00:00`).toLocaleDateString(DESK.locale, { weekday: 'short', day: 'numeric', month: 'short' });

const message = (b) => `Hello ${b.name}, your booking at ${DESK.name} is confirmed: ${b.service} on ${dayName(b.date)} at ${b.time}. See you!`;

export { dayName };

/** One booking: when, who, what, and what can be done with it. */
export default function BookingRow({ booking: b, onEdit, showDay }) {
  return (
    <div className="row desk-booking">
      <strong className="desk-time">{b.time}</strong>
      <div className="grow">
        <strong>{b.name}</strong> {b.extra && <small>· {b.extra}</small>}
        <div>
          <small>
            {showDay ? `${dayName(b.date)} · ` : ''}
            {b.service} · {b.minutes} min · {money(b.price)}
          </small>
        </div>
      </div>
      {b.status === 'done' && <span className="badge good">Done</span>}
      {b.status === 'cancelled' && <span className="badge bad">Cancelled</span>}
      {b.status === 'booked' && (
        <div className="desk-row-actions">
          <button type="button" className="primary" onClick={() => desk.setStatus(b.id, 'done')}>
            <Icon name="check" size={16} />
            Done
          </button>
          {onEdit && (
            <button type="button" onClick={() => onEdit(b)}>
              <Icon name="edit" size={16} />
              Edit
            </button>
          )}
          {b.phone && (
            <a className="btn" href={`https://wa.me/${phoneDigits(b.phone)}?text=${encodeURIComponent(message(b))}`} target="_blank" rel="noreferrer">
              <Icon name="share" size={16} />
              Confirm
            </a>
          )}
          <button type="button" className="quiet" onClick={() => window.confirm(`Cancel ${b.name}'s ${b.service} at ${b.time}?`) && desk.setStatus(b.id, 'cancelled')}>
            <Icon name="close" size={16} />
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
