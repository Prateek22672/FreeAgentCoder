import { useEffect, useState } from 'react';
import { DESK } from '../config.js';
import { dayKey, dayName, endedList, endingSoon, planEnd, renewalStart, statusOf } from '../plans.js';
import { reminderLink, reminderText } from '../reminder.js';
import { desk, planNamed, useDesk } from '../store.js';
import { money } from '../format.js';
import { Icon } from '../icons.jsx';

const show = (day) => dayName(day, DESK.locale);

/** The member named in the address: #/renewals/<id> opens the renewal of that member. */
const fromAddress = () => window.location.hash.replace(/^#\/?/, '').split('/')[1] ?? '';

/** Choose the plan and how it was paid; the payment is recorded and the end date moved on. */
function RenewForm({ member, today, onDone, onCancel }) {
  const [plan, setPlan] = useState(planNamed(member.plan) ? member.plan : (DESK.plans[0]?.name ?? ''));
  const [method, setMethod] = useState(DESK.payments[0] ?? '');
  const [problem, setProblem] = useState('');
  const chosen = planNamed(plan);
  const from = renewalStart(member, today);
  const status = statusOf(member, today, DESK.remindDays);
  const submit = (e) => {
    e.preventDefault();
    const result = desk.renew(member.id, plan, method);
    if (result.problem) setProblem(result.problem);
    else onDone(result);
  };
  return (
    <section className="card stack" aria-labelledby="renew-title">
      <div>
        <h2 id="renew-title">Renew {member.name}</h2>
        <p className="muted">
          {member.plan} plan, {status.key === 'ended' ? 'ended on' : 'ends on'} {show(member.end)}.{' '}
          {status.key === 'ended' ? 'The new plan starts today.' : 'The new plan starts the day after, so no days are lost.'}
        </p>
      </div>
      <form className="stack" onSubmit={submit}>
        <div className="fields">
          <label>
            Plan
            <select value={plan} onChange={(e) => setPlan(e.target.value)}>
              {DESK.plans.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name} · {money(p.price)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Paid by
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              {DESK.payments.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        </div>
        {chosen && (
          <ul className="desk-figures">
            <li>
              <span>New plan runs</span>
              <strong>
                {show(from)} to {show(planEnd(from, chosen))}
              </strong>
            </li>
            <li>
              <span>Amount</span>
              <strong>{money(chosen.price)}</strong>
            </li>
          </ul>
        )}
        {problem && (
          <p className="desk-problem" role="alert">
            {problem}
          </p>
        )}
        <div className="actions">
          <button type="submit" className="primary">
            <Icon name="check" size={16} />
            Renew and record {chosen ? money(chosen.price) : ''}
          </button>
          <button type="button" className="quiet" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}

/** Whose plan ends soon and who has lapsed: a reminder on WhatsApp or a copy, and the renewal itself. */
export default function Renewals() {
  const { members, payments } = useDesk();
  const [picked, setPicked] = useState(fromAddress);
  const [said, setSaid] = useState('');
  const today = dayKey();
  const days = DESK.remindDays;
  const soon = endingSoon(members, today, days);
  const ended = endedList(members, today, 30);
  const member = members.find((m) => m.id === picked);
  // The latest renewal made today can be taken back (a wrong plan, a slip of the finger).
  const last = payments.find((p) => p.kind === 'renewal' && p.was && p.day === today);
  const lastMember = last && members.find((m) => m.id === last.memberId);

  useEffect(() => {
    const follow = () => setPicked(fromAddress());
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

  const open = (m) => {
    setPicked(m.id);
    setSaid('');
    window.scrollTo(0, 0);
  };
  const close = () => {
    setPicked('');
    if (fromAddress()) window.history.replaceState(null, '', '#/renewals');
  };
  const copy = async (m) => {
    try {
      await navigator.clipboard.writeText(reminderText(m, today));
      setSaid(`Copied the reminder for ${m.name}.`);
    } catch {
      setSaid(reminderText(m, today));
    }
  };
  const undo = () => {
    const result = desk.undoRenewal(last.id);
    setSaid(result.problem ?? `The renewal of ${lastMember?.name ?? 'that member'} is undone.`);
  };

  const rows = (list) => (
    <div className="list">
      {list.map((m) => {
        const status = statusOf(m, today, days);
        return (
          <div className="row desk-reminder" key={m.id}>
            <div className="grow">
              <strong>{m.name}</strong> <small>{[m.plan, m.phone].filter(Boolean).join(' · ')}</small>
              <div>
                <small>
                  {status.key === 'ended' ? 'Ended on' : 'Ends on'} {show(m.end)}
                </small>
              </div>
            </div>
            <span className={`badge ${status.tone}`}>{status.label}</span>
            <div className="desk-row-actions">
              {m.phone && (
                <a className="btn" href={reminderLink(m, today)} target="_blank" rel="noreferrer" aria-label={`Remind ${m.name} on WhatsApp`}>
                  <Icon name="share" size={16} />
                  Remind
                </a>
              )}
              <button type="button" onClick={() => copy(m)} aria-label={`Copy the reminder for ${m.name}`}>
                Copy
              </button>
              <button type="button" className="primary" onClick={() => open(m)} aria-label={`Renew ${m.name}`}>
                <Icon name="calendar" size={16} />
                Renew
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      <header className="head">
        <div>
          <h1>Renewals</h1>
          <p>
            {soon.length} ending in the next {days} days, {ended.length} ended in the last 30 days.
          </p>
        </div>
      </header>

      {said && (
        <p className="note" role="status">
          {said}
        </p>
      )}

      {last && lastMember && (
        <p className="note" role="status">
          Renewed {lastMember.name} on {last.plan} till {show(last.to)}, {money(last.amount)} by {last.method}.{' '}
          <button type="button" className="quiet" onClick={undo}>
            <Icon name="undo" size={16} />
            Undo
          </button>
        </p>
      )}

      {member && (
        <RenewForm
          key={member.id}
          member={member}
          today={today}
          onCancel={close}
          onDone={() => {
            close();
            setSaid('');
          }}
        />
      )}

      <section className="card stack">
        <h2>Ending in the next {days} days</h2>
        {soon.length === 0 ? <p className="empty">No plans end in the next {days} days.</p> : rows(soon)}
      </section>

      <section className="card stack">
        <h2>Ended in the last 30 days</h2>
        {ended.length === 0 ? <p className="empty">No plans ended in the last 30 days.</p> : rows(ended)}
      </section>
    </>
  );
}
