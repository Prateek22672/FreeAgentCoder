import { useEffect, useState } from 'react';
import { DESK } from './config.js';
import { Side } from './Side.jsx';
import { useDesk } from './store.js';
import { checkinsOn, collected, dayKey, endingSoon, isActive, monthOf } from './plans.js';
import { money, plural } from './format.js';
import { lookClass } from './board/Board.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Members from './pages/Members.jsx';
import Renewals from './pages/Renewals.jsx';
import Checkins from './pages/Checkins.jsx';
import './desk.css';

const SCREENS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'home', Page: Dashboard },
  { id: 'members', label: DESK.many, icon: 'people', Page: Members },
  { id: 'renewals', label: 'Renewals', icon: 'bell', Page: Renewals },
  { id: 'checkins', label: 'Check-ins', icon: 'check', Page: Checkins },
];

/** The screen in the address (#/renewals, or #/renewals/<member> to renew one), so a reload opens the same one. */
function fromAddress() {
  const id = window.location.hash.replace(/^#\/?/, '').split(/[?/]/)[0];
  return SCREENS.find((screen) => screen.id === id) ?? SCREENS[0];
}

/** What the side menu shows beside the screens: plans ending soon, who is in, and how full today is. */
function sideFacts({ members, payments, checkins }) {
  const today = dayKey();
  const soon = endingSoon(members, today, DESK.remindDays).length;
  const active = members.filter((m) => isActive(m, today)).length;
  const inToday = checkinsOn(checkins, today).length;
  return {
    counts: {
      renewals: { value: soon, label: `${plural(soon, 'plan')} ending in the next ${DESK.remindDays} days`, tone: 'warn' },
      checkins: { value: inToday, label: `${inToday} checked in today` },
    },
    summary: { label: 'In today', value: `${inToday} of ${active} active`, share: active ? inToday / active : 0, note: `${money(collected(payments, monthOf(today)))} collected this month` },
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
      <Side screens={SCREENS} current={screen.id} icon={DESK.icon ?? 'people'} kind={`${DESK.many} and plans`} counts={facts.counts} summary={facts.summary} />
      <main className="main">
        <Page />
      </main>
    </div>
  );
}
