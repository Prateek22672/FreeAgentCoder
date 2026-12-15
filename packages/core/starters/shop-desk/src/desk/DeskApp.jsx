import { useEffect, useState } from 'react';
import { DESK } from './config.js';
import { Icon } from './icons.jsx';
import Billing from './pages/Billing.jsx';
import Inventory from './pages/Inventory.jsx';
import Invoices from './pages/Invoices.jsx';
import Returns from './pages/Returns.jsx';
import Activity from './pages/Activity.jsx';
import './desk.css';

const SCREENS = [
  { id: 'billing', label: 'Billing', icon: 'bill', Page: Billing },
  { id: 'inventory', label: 'Inventory', icon: 'box', Page: Inventory },
  { id: 'invoices', label: 'Invoices', icon: 'invoice', Page: Invoices },
  { id: 'returns', label: 'Returns', icon: 'undo', Page: Returns },
  { id: 'activity', label: 'Activity log', icon: 'list', Page: Activity },
].filter((screen) => DESK.screens.includes(screen.id));

/** The screen in the address (#/invoices), so a reload or a shared link opens the same one. */
function fromAddress() {
  const id = window.location.hash.replace(/^#\/?/, '').split(/[?/]/)[0];
  return SCREENS.find((screen) => screen.id === id) ?? SCREENS[0];
}

/** The desk: a side menu on a computer (a tab bar on a phone) and the open screen. */
export default function DeskApp() {
  const [screen, setScreen] = useState(fromAddress);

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
    <div className="app">
      <nav className="side" aria-label="Screens">
        <div className="brand">
          <Icon name="store" size={22} />
          <span>{DESK.name}</span>
        </div>
        {SCREENS.map((s) => (
          <a key={s.id} href={`#/${s.id}`} className={s.id === screen.id ? 'active' : undefined} aria-current={s.id === screen.id ? 'page' : undefined}>
            <Icon name={s.icon} />
            <span>{s.label}</span>
          </a>
        ))}
      </nav>
      <main className="main">
        <Page />
      </main>
    </div>
  );
}
