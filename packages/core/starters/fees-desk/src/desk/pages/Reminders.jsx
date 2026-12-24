import { useState } from 'react';
import { DESK } from '../config.js';
import { dueList, monthKey, monthName } from '../fees.js';
import { reminderLink, reminderText } from '../reminder.js';
import { useDesk } from '../store.js';
import { money } from '../format.js';
import { Icon } from '../icons.jsx';

/** Everyone who still owes, with a reminder ready to send on WhatsApp or copy. */
export default function Reminders() {
  const { members, payments } = useDesk();
  const [copied, setCopied] = useState('');
  const due = dueList(members, payments, monthKey());

  const copy = async (d) => {
    try {
      await navigator.clipboard.writeText(reminderText(d));
      setCopied(`Copied the reminder for ${d.member.name}.`);
    } catch {
      setCopied(reminderText(d));
    }
  };

  return (
    <>
      <header className="head">
        <div>
          <h1>Reminders</h1>
          <p>
            {due.length} still owe, {money(due.reduce((n, d) => n + d.total, 0))} in all.
          </p>
        </div>
      </header>

      {copied && (
        <p className="note" role="status">
          {copied}
        </p>
      )}

      <section className="card stack">
        {due.length === 0 ? (
          <p className="empty">Everyone is paid up. No reminders to send.</p>
        ) : (
          <div className="list">
            {due.map((d) => (
              <div className="row desk-reminder" key={d.member.id}>
                <div className="grow">
                  <strong>{d.member.name}</strong> <small>{d.member.group}</small>
                  <div>
                    <small>{d.months.map((x) => monthName(x.month, DESK.locale)).join(', ')}</small>
                  </div>
                </div>
                <strong>{money(d.total)}</strong>
                <div className="desk-row-actions">
                  {d.member.phone && (
                    <a className="btn primary" href={reminderLink(d)} target="_blank" rel="noreferrer">
                      <Icon name="share" size={16} />
                      WhatsApp
                    </a>
                  )}
                  <button type="button" onClick={() => copy(d)}>
                    Copy
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
