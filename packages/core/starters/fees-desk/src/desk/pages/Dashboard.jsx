import { DESK } from '../config.js';
import { addMonths, dueList, feeFor, monthKey, monthName, monthSummary, paidFor } from '../fees.js';
import { reminderLink } from '../reminder.js';
import { desk, useDesk } from '../store.js';
import { brief, money } from '../format.js';
import { Icon } from '../icons.jsx';
import Board from '../board/Board.jsx';

const shortMonth = (month) => {
  const [year, m] = month.split('-').map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString(DESK.locale, { month: 'short' });
};

/** The month at a glance, in the shape of the app's design (DESK.look): what came in, what is due and who owes. */
export default function Dashboard() {
  const { members, payments } = useDesk();
  const month = monthKey();
  const figures = monthSummary(members, payments, month);
  const due = dueList(members, payments, month);
  const owes = new Map(due.map((d) => [d.member.id, d]));
  const total = figures.collected + figures.due;
  const share = total > 0 ? Math.round((figures.collected / total) * 100) : 0;
  const nameOf = (id) => members.find((m) => m.id === id)?.name ?? '';

  // Six months to now: what came in for each, and what was still to come.
  const months = [-5, -4, -3, -2, -1, 0].map((back) => addMonths(month, back));
  const byMonth = months.map((m) => monthSummary(members, payments, m));
  const active = members.filter((m) => m.active);
  const billed = active.filter((m) => m.joined <= month);
  const partly = billed.filter((m) => {
    const paid = paidFor(payments, m.id, month);
    return paid > 0 && paid < feeFor(m, month);
  }).length;

  const people = [...active]
    .map((m) => ({ member: m, owed: owes.get(m.id), paid: paidFor(payments, m.id, month), fee: feeFor(m, month) }))
    .sort((a, b) => (b.owed?.total ?? 0) - (a.owed?.total ?? 0) || a.member.name.localeCompare(b.member.name));

  // This month day by day, the payments that came in: for a design with a month calendar.
  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
  const length = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const paidOn = (day) =>
    payments.filter((p) => {
      const at = new Date(p.at);
      return at.getFullYear() === now.getFullYear() && at.getMonth() === now.getMonth() && at.getDate() === day;
    });

  return (
    <Board
      look={DESK.look}
      head={{ title: 'Dashboard', sub: `${DESK.name} · ${monthName(month, DESK.locale)}`, action: { href: '#/fees', label: 'Record a payment', icon: 'wallet' } }}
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
        { label: 'Collected this month', icon: 'wallet', value: money(figures.collected), note: `${share}% of ${money(total)}`, trend: byMonth.map((f) => f.collected) },
        { label: 'Still due this month', icon: 'calendar', value: money(figures.due), note: `${figures.owing} to pay`, tone: figures.due > 0 ? 'warn' : undefined, trend: byMonth.map((f) => f.due) },
        { label: DESK.many, icon: 'people', value: String(active.length), note: `${figures.paid} paid up`, trend: months.map((m) => active.filter((p) => p.joined <= m).length) },
        { label: 'Owing', icon: 'bell', value: String(due.length), note: due.length ? `${money(due.reduce((n, d) => n + d.total, 0))} in all` : 'Everyone is paid up', tone: due.length ? 'bad' : 'good', trend: byMonth.map((f) => f.owing) },
      ]}
      trend={{
        title: 'Collected by month',
        total: money(byMonth.reduce((n, f) => n + f.collected, 0)),
        note: 'last six months',
        labels: months.map(shortMonth),
        series: [
          { name: 'Collected', values: byMonth.map((f) => f.collected) },
          { name: 'Still due', values: byMonth.map((f) => f.due) },
        ],
      }}
      share={{
        title: monthName(month, DESK.locale),
        center: `${share}%`,
        caption: 'collected',
        parts: [
          { name: 'Paid', value: figures.paid, note: 'paid up' },
          { name: 'Partly paid', value: partly, note: 'paid in part' },
          { name: 'Not paid', value: Math.max(0, figures.owing - partly), note: 'nothing yet' },
        ],
      }}
      list={{
        title: `${DESK.many} this month`,
        link: { href: '#/reminders', label: 'All reminders' },
        columns: [DESK.one, 'Status', 'Owes'],
        shareLabel: 'Paid this month',
        empty: `No ${DESK.many.toLowerCase()} yet.`,
        rows: people.slice(0, 6).map(({ member, owed, paid, fee }) => {
          const late = owed && owed.months.length > 1;
          return {
            id: member.id,
            name: member.name,
            sub: [member.group, owed ? (late ? `${owed.months.length} months` : monthName(owed.months[0].month, DESK.locale)) : 'Paid up'].filter(Boolean).join(' · '),
            value: owed ? money(owed.total) : 'Paid',
            short: owed ? brief(owed.total) : 'Paid',
            amount: owed ? owed.total : fee,
            share: fee ? Math.min(1, paid / fee) : 1,
            status: owed ? { label: late ? 'Overdue' : paid > 0 ? 'Partly paid' : 'Due', tone: late ? 'bad' : 'warn' } : { label: 'Paid', tone: 'good' },
            action:
              owed && member.phone ? (
                <a className="btn" href={reminderLink(owed)} target="_blank" rel="noreferrer">
                  <Icon name="share" size={16} />
                  Remind
                </a>
              ) : null,
          };
        }),
      }}
      side={{
        title: 'Latest payments',
        link: { href: '#/fees', label: 'All fees' },
        empty: 'No payments yet.',
        items: payments.slice(0, 5).map((p) => ({ id: p.id, name: nameOf(p.memberId), sub: `${monthName(p.month, DESK.locale)} · ${p.method}`, value: money(p.amount) })),
      }}
      calendar={{
        title: firstDay.toLocaleDateString(DESK.locale, { month: 'long', year: 'numeric' }),
        link: { href: '#/fees', label: 'All fees' },
        lead: (firstDay.getDay() + 6) % 7,
        days: Array.from({ length }, (_, i) => {
          const got = paidOn(i + 1);
          const said = got.length ? `${got.length} ${got.length === 1 ? 'payment' : 'payments'}, ${money(got.reduce((n, p) => n + p.amount, 0))}` : 'no payments';
          return { key: String(i + 1), day: i + 1, count: got.length, today: i + 1 === now.getDate(), label: `${i + 1} ${shortMonth(month)}: ${said}` };
        }),
      }}
    />
  );
}
