import { useEffect, useState } from 'react';
import { DESK } from './config.js';
import { Side } from './Side.jsx';
import { useDesk } from './store.js';
import { dueList, monthKey, monthName, monthSummary } from './fees.js';
import { money } from './format.js';
import { lookClass } from './board/Board.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Members from './pages/Members.jsx';
import Fees from './pages/Fees.jsx';
import Reminders from './pages/Reminders.jsx';
import './desk.css';

const SCREENS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'home', Page: Dashboard },
  { id: 'members', label: DESK.many, icon: 'people', Page: Members },
  { id: 'fees', label: 'Fees', icon: 'wallet', Page: Fees },
  { id: 'reminders', label: 'Reminders', icon: 'bell', Page: Reminders },
];

/** The screen in the address (#/fees), so a reload or a shared link opens the same one. */
function fromAddress() {
  const id = window.location.hash.replace(/^#\/?/, '').split(/[?/]/)[0];
  return SCREENS.find((screen) => screen.id === id) ?? SCREENS[0];
}

/** What the side menu shows beside the screens: who still owes, and how much of the month is in. */
function sideFacts({ members, payments }) {
  const month = monthKey();
  const { collected, due } = monthSummary(members, payments, month);
  const owing = dueList(members, payments, month).length;
  const billed = collected + due;
  return {
    counts: { reminders: { value: owing, label: `${owing} still to pay`, tone: 'warn' } },
    summary: { label: monthName(month, DESK.locale), value: `${billed > 0 ? Math.round((collected / billed) * 100) : 0}% collected`, share: billed > 0 ? collected / billed : 0, note: `${money(collected)} of ${money(billed)}` },
  };
}

/** The desk: a side menu on a computer (a tab bar on a phone) and the open screen. */
export default function DeskApp() {
  const [screen, setScreen] = useState(fromAddress);
  const facts = sideFacts(useDesk());

  useEffect(() => {
    const follow = () => setScreen(fromAddress());
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

  useEffect(() => {
    document.title = `${screen.label} · ${DESK.name}`;
    window.scrollTo(0, 0);
  }, [screen]);

  const { Page } = screen;
  return (
    <div className={`app ${lookClass(DESK.look)}`}>
      <Side screens={SCREENS} current={screen.id} icon={DESK.icon ?? 'wallet'} kind={`${DESK.many} and fees`} counts={facts.counts} summary={facts.summary} />
      <main className="main">
        <Page />
      </main>
    </div>
  );
}
