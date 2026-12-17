import { DESK } from './config.js';
import { Account } from './Account.jsx';
import { Icon } from './icons.jsx';
import { onServer } from './saved.js';

/**
 * The side menu, made like a designed one (16 Dec: the owner found a plain column of four links "stuck on"): the app's
 * mark and name with what it is for, its screens with a count where one helps, one live figure with a bar, and where
 * the work is kept. On a phone it is the tab bar along the bottom, and only the screens show.
 *
 * counts: { [screenId]: { value, label, tone? } }   summary: { label, value, share?, note? }
 */
export function Side({ screens, current, icon, kind, counts = {}, summary }) {
  return (
    <nav className="side" aria-label="Screens">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <Icon name={icon} size={18} />
        </span>
        <span className="brand-text">
          <strong>{DESK.name}</strong>
          {kind && <small>{kind}</small>}
        </span>
      </div>
      <p className="side-label">Menu</p>
      {screens.map((s) => {
        const count = counts[s.id];
        return (
          <a key={s.id} href={`#/${s.id}`} className={s.id === current ? 'active' : undefined} aria-current={s.id === current ? 'page' : undefined}>
            <Icon name={s.icon} />
            <span>{s.label}</span>
            {count?.value ? (
              <em className={`side-count${count.tone ? ` tone-${count.tone}` : ''}`} title={count.label}>
                {count.value}
              </em>
            ) : null}
          </a>
        );
      })}
      <div className="side-foot">
        {summary && (
          <div className="side-card">
            <span className="side-card-label">{summary.label}</span>
            <strong>{summary.value}</strong>
            {summary.share !== undefined && (
              <span className="side-meter" aria-hidden="true">
                <i style={{ width: `${Math.round(Math.max(0, Math.min(1, summary.share || 0)) * 100)}%` }} />
              </span>
            )}
            {summary.note && <small>{summary.note}</small>}
          </div>
        )}
        {onServer() ? (
          <Account />
        ) : (
          <p className="side-saved">
            <Icon name="check" size={14} />
            Saved on this computer
          </p>
        )}
      </div>
    </nav>
  );
}
