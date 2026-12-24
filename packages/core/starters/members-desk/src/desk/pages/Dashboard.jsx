import { DESK } from '../config.js';
import { addDays, addMonths, byPlan, checkinsOn, collected, dayKey, dayName, endedList, endingSoon, isActive, monthName, monthOf, round, statusOf, used } from '../plans.js';
import { reminderLink } from '../reminder.js';
import { desk, planNamed, useDesk } from '../store.js';
import { money, plural } from '../format.js';
import { Icon } from '../icons.jsx';
import Board from '../board/Board.jsx';

const shortMonth = (month) => {
  const [year, m] = month.split('-').map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString(DESK.locale, { month: 'short' });
};

const shortDay = (day) => {
  const [year, m, d] = day.split('-').map(Number);
  return new Date(year, m - 1, d).toLocaleDateString(DESK.locale, { day: 'numeric', month: 'short' });
};

/** At most three parts, so each has its own colour: the two most taken plans and the rest together. */
function planParts(split) {
  const parts = split.length > 3 ? [...split.slice(0, 2), { name: 'Other plans', value: split.slice(2).reduce((n, p) => n + p.value, 0) }] : split;
  return parts.map((p) => ({ ...p, note: plural(p.value, DESK.one.toLowerCase(), DESK.many.toLowerCase()) }));
}

/** The desk at a glance, in the shape of the app's design (DESK.look): who is active, whose plan ends, who is in, the money. */
export default function Dashboard() {
  const { members, payments, checkins } = useDesk();
  const today = dayKey();
  const month = monthOf(today);
  const days = DESK.remindDays;
  const nameOf = (id) => members.find((m) => m.id === id);

  const active = members.filter((m) => isActive(m, today));
  const soon = endingSoon(members, today, days);
  const lately = endedList(members, today, 30);
  const inToday = checkinsOn(checkins, today);
  const got = collected(payments, month);
  const paidThisMonth = payments.filter((p) => monthOf(p.day) === month).length;
  const joinedThisMonth = members.filter((m) => monthOf(m.joined) === month).length;

  // Six months to now: the money in each (renewals and new members), who was active at each month's end, and the
  // plans that ended in each.
  const months = [-5, -4, -3, -2, -1, 0].map((back) => addMonths(month, back));
  const monthEnd = (m) => (m === month ? today : addDays(`${addMonths(m, 1)}-01`, -1));
  const byMonth = months.map((m) => collected(payments, m));
  const renewals = months.map((m) => collected(payments, m, 'renewal'));
  const week = [-6, -5, -4, -3, -2, -1, 0].map((back) => checkinsOn(checkins, addDays(today, back)).length);
  const split = planParts(byPlan(members, DESK.plans, today));
  const top = split[0];
  const topShare = active.length && top ? Math.round((top.value / active.length) * 100) : 0;

  // Whose plan ends in the next days, then who ended in them: each with a reminder and a renewal.
  const due = [...soon, ...endedList(members, today, days)].slice(0, 8);

  // This month day by day: how many came in.
  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
  const length = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const cameOn = (day) => checkinsOn(checkins, `${month}-${String(day).padStart(2, '0')}`).length;

  return (
    <Board
      look={DESK.look}
      head={{ title: 'Dashboard', sub: `${DESK.name} · ${dayName(today, DESK.locale)}`, action: { href: '#/checkins', label: 'Check someone in', icon: 'check' } }}
      notice={
        members.some((m) => m.sample) && (
          <div className="note">
            These are sample {DESK.many.toLowerCase()} to show how it works.{' '}
            <button type="button" className="quiet" onClick={() => desk.removeSamples()}>
              Remove the samples
            </button>
          </div>
        )
      }
      figures={[
        { label: `Active ${DESK.many.toLowerCase()}`, icon: 'people', value: String(active.length), note: `${joinedThisMonth} joined this month`, trend: months.map((m) => members.filter((x) => isActive(x, monthEnd(m))).length), parts: split },
        { label: `Ending in ${days} days`, icon: 'bell', value: String(soon.length), note: lately.length ? `${lately.length} ended in the last 30 days` : 'None ended lately', tone: soon.length ? 'warn' : undefined, trend: months.map((m) => members.filter((x) => monthOf(x.end) === m).length) },
        { label: 'Checked in today', icon: 'check', value: String(inToday.length), note: active.length ? `${Math.round((inToday.length / active.length) * 100)}% of active ${DESK.many.toLowerCase()}` : 'No one active yet', trend: week },
        { label: 'Collected this month', icon: 'wallet', value: money(got), note: `${plural(paidThisMonth, 'payment')}`, tone: got > 0 ? 'good' : undefined, trend: byMonth },
      ]}
      trend={{
        title: 'Collected by month',
        total: money(byMonth.reduce((n, x) => n + x, 0)),
        note: 'last six months',
        labels: months.map(shortMonth),
        series: [{ name: 'Collected', values: byMonth }],
        stacks: [
          { name: 'Renewals', values: renewals },
          { name: `New ${DESK.many.toLowerCase()}`, values: byMonth.map((x, i) => round(x - renewals[i])) },
        ],
      }}
      share={{
        title: `${DESK.many} by plan`,
        center: `${topShare}%`,
        caption: top && top.value ? `on ${top.name}` : 'active',
        parts: split,
      }}
      list={{
        title: `Plans ending in the next ${days} days`,
        link: { href: '#/renewals', label: 'All renewals' },
        columns: [DESK.one, 'Status', 'Ends'],
        shareLabel: 'Plan used',
        empty: `No plans end in the next ${days} days.`,
        rows: due.map((m) => {
          const status = statusOf(m, today, days);
          // The pill says which group (the table's chips filter by it); the line under the name says how many days.
          const group = status.key === 'ended' ? 'Ended' : status.days === 0 ? 'Ends today' : 'Ends soon';
          return {
            id: m.id,
            name: m.name,
            sub: `${m.plan} · ${status.label}`,
            value: shortDay(m.end),
            short: status.key === 'ended' ? 'Ended' : status.days === 0 ? 'Today' : `${status.days}d`,
            amount: planNamed(m.plan)?.price ?? 0,
            share: used(m, today),
            status: { label: group, tone: status.tone },
            action: (
              <span className="desk-row-actions">
                {m.phone && (
                  <a className="btn" href={reminderLink(m, today)} target="_blank" rel="noreferrer" aria-label={`Remind ${m.name} on WhatsApp`}>
                    <Icon name="share" size={16} />
                    Remind
                  </a>
                )}
                <a className="btn" href={`#/renewals/${m.id}`} aria-label={`Renew ${m.name}`}>
                  <Icon name="calendar" size={16} />
                  Renew
                </a>
              </span>
            ),
          };
        }),
      }}
      side={{
        title: 'Checked in today',
        link: { href: '#/checkins', label: 'Check-ins' },
        empty: 'No one has checked in yet today.',
        items: inToday.slice(0, 6).map((c) => {
          const m = nameOf(c.memberId);
          return { id: `${c.memberId}-${c.day}`, name: m?.name ?? 'Removed', sub: m ? `${m.plan} · ${statusOf(m, today, days).label}` : '', value: c.time };
        }),
      }}
      calendar={{
        title: monthName(month, DESK.locale),
        link: { href: '#/checkins', label: 'Check-ins' },
        lead: (firstDay.getDay() + 6) % 7,
        days: Array.from({ length }, (_, i) => {
          const count = cameOn(i + 1);
          return { key: String(i + 1), day: i + 1, count, today: i + 1 === now.getDate(), label: `${i + 1} ${shortMonth(month)}: ${count ? plural(count, 'check-in') : 'no check-ins'}` };
        }),
      }}
    />
  );
}
