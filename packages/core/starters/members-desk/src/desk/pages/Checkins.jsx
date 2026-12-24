import { useState } from 'react';
import { DESK } from '../config.js';
import { checkedIn, checkinsOn, dayKey, dayName, isActive, statusOf } from '../plans.js';
import { desk, useDesk } from '../store.js';
import { plural } from '../format.js';
import { Icon } from '../icons.jsx';

/** Who came in today: find a member by name or phone and check them in (once a day), or take a check-in back. */
export default function Checkins() {
  const { members, checkins } = useDesk();
  const [query, setQuery] = useState('');
  const [problem, setProblem] = useState('');
  const [said, setSaid] = useState('');
  const today = dayKey();
  const todays = checkinsOn(checkins, today);
  const byId = new Map(members.map((m) => [m.id, m]));
  const active = members.filter((m) => isActive(m, today)).length;

  const wanted = query.trim().toLowerCase();
  const digits = wanted.replace(/\D/g, '');
  const matches = wanted ? members.filter((m) => m.name.toLowerCase().includes(wanted) || (digits.length >= 3 && m.phone.replace(/\D/g, '').includes(digits))) : [];
  // With nothing typed: the active members not in yet, so the usual faces are one press away.
  const waiting = members.filter((m) => isActive(m, today) && !checkedIn(checkins, m.id, today)).sort((a, b) => a.name.localeCompare(b.name));
  const shown = (wanted ? matches : waiting).slice(0, 8);
  const more = (wanted ? matches : waiting).length - shown.length;

  const checkIn = (m) => {
    const result = desk.checkIn(m.id);
    setProblem(result.problem ?? '');
    setSaid(result.problem ? '' : `${m.name} is checked in.`);
    if (!result.problem) setQuery('');
  };
  const takeBack = (id, name) => {
    desk.takeBack(id);
    setProblem('');
    setSaid(name ? `${name}'s check-in for today is taken back.` : 'That check-in is taken back.');
  };
  // Enter in the search checks in the one member it finds.
  const submit = (e) => {
    e.preventDefault();
    if (matches.length === 1) checkIn(matches[0]);
    else setProblem(matches.length ? 'More than one matches: press Check in beside the right one.' : wanted ? 'No one matches that.' : 'Type a name or phone number.');
  };

  return (
    <>
      <header className="head">
        <div>
          <h1>Check-ins</h1>
          <p>
            {plural(todays.length, 'check-in')} today, of {active} active {DESK.many.toLowerCase()}.
          </p>
        </div>
      </header>

      {said && (
        <p className="note" role="status">
          {said}
        </p>
      )}

      <div className="split">
        <section className="card stack">
          <h2>Check someone in</h2>
          <form onSubmit={submit}>
            <input type="search" aria-label="Find a member by name or phone" placeholder="Name or phone number" value={query} onChange={(e) => setQuery(e.target.value)} />
          </form>
          {problem && (
            <p className="desk-problem" role="alert">
              {problem}
            </p>
          )}
          {shown.length === 0 ? (
            <p className="empty">{wanted ? 'No one matches that.' : members.length ? `Every active ${DESK.one.toLowerCase()} is in today.` : `No ${DESK.many.toLowerCase()} yet.`}</p>
          ) : (
            <div className="list">
              {shown.map((m) => {
                const status = statusOf(m, today, DESK.remindDays);
                const done = checkedIn(checkins, m.id, today);
                return (
                  <div className="row desk-reminder" key={m.id}>
                    <div className="grow">
                      <strong>{m.name}</strong>
                      <div>
                        <small>{[m.plan, m.phone].filter(Boolean).join(' · ')}</small>
                      </div>
                    </div>
                    <span className={`badge ${status.tone}`}>{status.label}</span>
                    {done ? (
                      <span className="badge good">In today</span>
                    ) : status.key === 'ended' ? (
                      <a className="btn" href={`#/renewals/${m.id}`} aria-label={`Renew ${m.name}`}>
                        <Icon name="calendar" size={16} />
                        Renew
                      </a>
                    ) : (
                      <button type="button" className="primary" onClick={() => checkIn(m)} aria-label={`Check in ${m.name}`}>
                        <Icon name="check" size={16} />
                        Check in
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {more > 0 && <small>{more} more: type a name to find them.</small>}
        </section>

        <section className="card stack">
          <h2>In today · {dayName(today, DESK.locale)}</h2>
          {todays.length === 0 ? (
            <p className="empty">No one has checked in yet today.</p>
          ) : (
            <div className="list">
              {todays.map((c) => {
                const m = byId.get(c.memberId);
                return (
                  <div className="row desk-reminder" key={`${c.memberId}-${c.day}`}>
                    <span className="desk-time">{c.time}</span>
                    <div className="grow">
                      <strong>{m?.name ?? 'Removed'}</strong>
                      {m && (
                        <div>
                          <small>{m.plan}</small>
                        </div>
                      )}
                    </div>
                    <button type="button" className="quiet" onClick={() => takeBack(c.memberId, m?.name)} aria-label={`Take back the check-in of ${m?.name ?? 'this member'}`}>
                      <Icon name="undo" size={16} />
                      Take back
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
