import { useEffect, useState } from 'react';
import { DESK } from './config.js';
import { Side } from './Side.jsx';
import { useDesk } from './store.js';
import { addDays, agenda, dayKey, daySummary } from './booking.js';
import { money, plural } from './format.js';
import { lookClass } from './board/Board.jsx';
import Home from './pages/Home.jsx';
import Today from './pages/Today.jsx';
import Bookings from './pages/Bookings.jsx';
import Services from './pages/Services.jsx';
import Customers from './pages/Customers.jsx';
import './desk.css';

const SCREENS = [
  { id: 'today', label: 'Today', icon: 'home', Page: Today },
  { id: 'bookings', label: 'Bookings', icon: 'calendar', Page: Bookings },
  { id: 'services', label: 'Services', icon: 'tag', Page: Services },
  { id: 'customers', label: 'Customers', icon: 'people', Page: Customers },
];

/** The address decides: the desk's screens (#/bookings), or the front page customers book from. */
function fromAddress() {
  const id = window.location.hash.replace(/^#\/?/, '').split(/[?/]/)[0];
  return SCREENS.find((screen) => screen.id === id) ?? (DESK.landing ? null : SCREENS[0]);
}

/** What the side menu shows beside the screens: today's bookings, the week ahead, and how today is going. */
function sideFacts({ bookings }) {
  const today = dayKey();
  const { count, done, earned } = daySummary(bookings, today);
  const ahead = [1, 2, 3, 4, 5, 6, 7].reduce((n, d) => n + agenda(bookings, addDays(today, d)).length, 0);
  return {
    counts: {
      today: { value: count, label: `${plural(count, 'booking')} today` },
      bookings: { value: ahead, label: `${plural(ahead, 'booking')} in the next seven days` },
    },
    summary: { label: 'Today', value: count ? `${done} of ${count} done` : 'No bookings yet', share: count ? done / count : 0, note: `${money(earned)} earned so far` },
  };
}

export default function DeskApp() {
  const [screen, setScreen] = useState(fromAddress);
  const facts = sideFacts(useDesk());

  useEffect(() => {
    const follow = () => setScreen(fromAddress());
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

  useEffect(() => {
    document.title = screen ? `${screen.label} · ${DESK.name}` : DESK.name;
    window.scrollTo(0, 0);
  }, [screen]);

  if (!screen) return <Home />;
  const { Page } = screen;
  return (
    <div className={`app ${lookClass(DESK.look)}`}>
      <Side screens={SCREENS} current={screen.id} icon={DESK.icon ?? 'calendar'} kind="Bookings" counts={facts.counts} summary={facts.summary} />
      <main className="main">
        <Page key={screen.id} />
      </main>
    </div>
  );
}
