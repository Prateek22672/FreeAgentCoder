import { useEffect, useState } from 'react';
import { DESK } from './config.js';
import { Side } from './Side.jsx';
import { reorderAt, useDesk } from './store.js';
import { money, plural } from './format.js';
import { lookClass } from './board/Board.jsx';
import Billing from './pages/Billing.jsx';
import Inventory from './pages/Inventory.jsx';
import Invoices from './pages/Invoices.jsx';
import Returns from './pages/Returns.jsx';
import Activity from './pages/Activity.jsx';
import Dashboard from './pages/Dashboard.jsx';
import './desk.css';

const SCREENS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'home', Page: Dashboard },
  { id: 'billing', label: 'Billing', icon: 'bill', Page: Billing },
  { id: 'inventory', label: 'Inventory', icon: 'box', Page: Inventory },
  { id: 'invoices', label: 'Invoices', icon: 'invoice', Page: Invoices },
  { id: 'returns', label: 'Returns', icon: 'undo', Page: Returns },
  { id: 'activity', label: 'Activity', icon: 'list', Page: Activity },
].filter((screen) => DESK.screens.includes(screen.id));

/** The screen in the address (#/invoices), so a reload or a shared link opens the same one. */
function fromAddress() {
  const id = window.location.hash.replace(/^#\/?/, '').split(/[?/]/)[0];
  return SCREENS.find((screen) => screen.id === id) ?? SCREENS[0];
}

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

/** What the side menu shows beside the screens: what needs restocking, today's bills, and today's sales. */
function sideFacts({ items, invoices, returns }) {
  const low = items.filter((item) => item.stock <= reorderAt(item)).length;
  const today = invoices.filter((inv) => sameDay(inv.at, Date.now()));
  const back = returns.filter((r) => sameDay(r.at, Date.now())).reduce((n, r) => n + r.amount, 0);
  const sales = today.reduce((n, inv) => n + inv.total, 0) - back;
  const days = [6, 5, 4, 3, 2, 1].map((ago) => {
    const d = new Date();
    d.setDate(d.getDate() - ago);
    return invoices.filter((inv) => sameDay(inv.at, d)).reduce((n, inv) => n + inv.total, 0);
  });
  const best = Math.max(sales, ...days);
  return {
    counts: {
      inventory: { value: low, label: `${low} at or below the reorder level`, tone: 'warn' },
      invoices: { value: today.length, label: `${plural(today.length, 'bill')} today` },
    },
    summary: { label: 'Sales today', value: money(sales), share: best > 0 ? sales / best : 0, note: best > sales ? `${plural(today.length, 'bill')} · best day ${money(best)}` : plural(today.length, 'bill') },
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
      <Side screens={SCREENS} current={screen.id} icon={DESK.icon ?? 'store'} kind="Billing and stock" counts={facts.counts} summary={facts.summary} />
      <main className="main">
        <Page />
      </main>
    </div>
  );
}
