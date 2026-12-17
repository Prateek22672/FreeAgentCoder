import { DESK } from '../config.js';
import { addDays, agenda, dayKey, daySummary } from '../booking.js';
import { desk, useDesk } from '../store.js';
import { brief, money } from '../format.js';
import { dayName } from '../BookingRow.jsx';
import { Icon } from '../icons.jsx';
import Board from '../board/Board.jsx';

const weekday = (day) => new Date(`${day}T00:00:00`).toLocaleDateString(DESK.locale, { weekday: 'short' });
const total = (list, of) => list.reduce((n, x) => n + of(x), 0);

/** Today in the shape of the app's design (DESK.look): the day's figures, the past week, the appointments in order. */
export default function Today() {
  const { bookings } = useDesk();
  const today = dayKey();
  const figures = daySummary(bookings, today);
  const list = agenda(bookings, today);
  const cancelled = bookings.filter((b) => b.date === today && b.status === 'cancelled').length;
  const past = [-6, -5, -4, -3, -2, -1, 0].map((n) => addDays(today, n));
  const ahead = [1, 2, 3, 4, 5, 6, 7].map((n) => addDays(today, n));
  const earnedWeek = total(past, (d) => daySummary(bookings, d).earned);
  const coming = total(ahead, (d) => agenda(bookings, d).length);
  // This month, day by day, for a design with a month calendar.
  const first = `${today.slice(0, 8)}01`;
  const length = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate();
  const month = Array.from({ length }, (_, i) => addDays(first, i));

  return (
    <Board
      look={DESK.look}
      head={{ title: 'Today', sub: `${DESK.name} · ${dayName(today)} · open ${DESK.open} to ${DESK.close}`, action: { href: '#/bookings?new', label: 'New booking', icon: 'plus' } }}
      notice={
        bookings.some((b) => b.sample) && (
          <div className="note">
            These are example bookings to show how the desk looks at work.{' '}
            <button type="button" className="quiet" onClick={() => desk.removeSamples()}>
              Remove the examples
            </button>
          </div>
        )
      }
      figures={[
        { label: 'Bookings today', icon: 'calendar', value: String(figures.count), note: `${figures.done} done`, trend: past.map((d) => daySummary(bookings, d).count) },
        { label: 'Expected today', icon: 'wallet', value: money(figures.expected), note: `${money(figures.earned)} earned so far`, trend: past.map((d) => daySummary(bookings, d).expected) },
        { label: 'Next seven days', icon: 'people', value: String(coming), note: coming === 1 ? 'booking ahead' : 'bookings ahead', trend: ahead.map((d) => agenda(bookings, d).length) },
        { label: 'Earned this week', icon: 'check', value: money(earnedWeek), note: 'last seven days', trend: past.map((d) => daySummary(bookings, d).earned) },
      ]}
      trend={{
        title: 'Earned by day',
        total: money(earnedWeek),
        note: 'last seven days',
        labels: past.map(weekday),
        series: [
          { name: 'Earned', values: past.map((d) => daySummary(bookings, d).earned) },
          { name: 'Still to come', values: past.map((d) => daySummary(bookings, d).expected - daySummary(bookings, d).earned) },
        ],
      }}
      share={{
        title: 'Today',
        center: `${figures.done}/${figures.count}`,
        caption: 'done',
        parts: [
          { name: 'Done', value: figures.done, note: 'finished' },
          { name: 'Still to come', value: figures.count - figures.done, note: 'booked' },
          { name: 'Cancelled', value: cancelled, note: 'called off' },
        ],
      }}
      list={{
        title: 'Appointments',
        link: { href: '#/bookings', label: 'All bookings' },
        columns: ['Customer', 'Status', 'Price'],
        empty: `Nothing booked today (${DESK.open} to ${DESK.close}).`,
        rows: list.map((b) => ({
          id: b.id,
          name: b.name,
          sub: `${b.time} · ${b.service} · ${b.minutes} min`,
          value: money(b.price),
          short: brief(b.price),
          amount: b.price,
          status: b.status === 'done' ? { label: 'Done', tone: 'good' } : { label: 'Coming up', tone: 'warn' },
          action:
            b.status === 'booked' ? (
              <button type="button" onClick={() => desk.setStatus(b.id, 'done')}>
                <Icon name="check" size={16} />
                Done
              </button>
            ) : null,
        })),
      }}
      side={{
        title: 'The week ahead',
        link: { href: '#/bookings', label: 'Bookings' },
        empty: 'Nothing booked yet for the coming days.',
        items: ahead
          .map((d) => ({ d, list: agenda(bookings, d) }))
          .filter(({ list: some }) => some.length)
          .slice(0, 5)
          .map(({ d, list: some }) => ({ id: d, mark: String(Number(d.slice(8))), name: dayName(d), sub: `${some.length} ${some.length === 1 ? 'booking' : 'bookings'} · from ${some[0].time}`, value: money(total(some, (b) => b.price)) })),
      }}
      calendar={{
        title: new Date(`${today}T00:00:00`).toLocaleDateString(DESK.locale, { month: 'long', year: 'numeric' }),
        link: { href: '#/bookings', label: 'Bookings' },
        lead: (new Date(`${first}T00:00:00`).getDay() + 6) % 7,
        days: month.map((d) => {
          const count = agenda(bookings, d).length;
          return { key: d, day: Number(d.slice(8)), count, today: d === today, label: `${dayName(d)}: ${count} ${count === 1 ? 'booking' : 'bookings'}` };
        }),
      }}
    />
  );
}
