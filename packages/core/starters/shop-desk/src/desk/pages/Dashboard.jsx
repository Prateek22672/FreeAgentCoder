import { DESK } from '../config.js';
import { profitOf } from '../billing.js';
import { desk, reorderAt, useDesk } from '../store.js';
import { brief, money, plural } from '../format.js';
import Board from '../board/Board.jsx';

const dayKey = (date) => new Date(date).toDateString();
const sum = (list, of) => list.reduce((n, x) => n + of(x), 0);
const timeOf = (iso) => new Date(iso).toLocaleTimeString(DESK.locale, { hour: 'numeric', minute: '2-digit' });

/** The day at a glance, in the shape of the app's design (DESK.look): sales, stock, what is running low, the bills. */
export default function Dashboard() {
  const { items, invoices, returns } = useDesk();
  const today = dayKey(Date.now());
  const days = [6, 5, 4, 3, 2, 1, 0].map((back) => {
    const d = new Date();
    d.setDate(d.getDate() - back);
    return d;
  });
  const billsOn = (d) => invoices.filter((inv) => dayKey(inv.at) === dayKey(d));
  const returnedOn = (d) => sum(returns.filter((r) => dayKey(r.at) === dayKey(d)), (r) => r.amount);
  const salesOn = (d) => sum(billsOn(d), (inv) => inv.total) - returnedOn(d);
  const todays = invoices.filter((inv) => dayKey(inv.at) === today);
  const sales = salesOn(new Date());
  const week = sum(days, salesOn);

  const out = items.filter((item) => item.stock < 1);
  // At or below its reorder level (its own, else the shop's).
  const low = items.filter((item) => item.stock >= 1 && item.stock <= reorderAt(item));
  const fine = items.length - out.length - low.length;
  const stocked = items.length ? Math.round((fine / items.length) * 100) : 0;
  const lowest = [...out, ...low.sort((a, b) => a.stock - b.stock)];
  const methods = DESK.payments.filter((p) => invoices.some((inv) => inv.payment === p));
  const pieces = sum(items, (i) => Math.max(0, i.stock));
  // What the stock on the shelves cost the shop, and what each day's bills made over their cost.
  const atCost = sum(items, (i) => (i.cost > 0 ? i.cost * Math.max(0, i.stock) : 0));
  const profitOn = (d) => sum(billsOn(d), (inv) => profitOf(inv, returns));

  return (
    <Board
      look={DESK.look}
      head={{ title: 'Dashboard', sub: `${DESK.name} · ${new Date().toLocaleDateString(DESK.locale, { weekday: 'long', day: 'numeric', month: 'long' })}`, action: { href: '#/billing', label: 'New bill', icon: 'plus' } }}
      notice={
        invoices.some((inv) => inv.sample) && (
          <div className="note">
            These are example bills to show how a week looks.{' '}
            <button type="button" className="quiet" onClick={() => desk.removeSamples()}>
              Remove the examples
            </button>
          </div>
        )
      }
      figures={[
        { label: 'Sales today', icon: 'wallet', value: money(sales), note: `${todays.length} ${todays.length === 1 ? 'bill' : 'bills'}`, trend: days.map(salesOn), parts: DESK.payments.map((p) => ({ name: p, value: sum(todays.filter((inv) => inv.payment === p), (inv) => inv.total), shown: money(sum(todays.filter((inv) => inv.payment === p), (inv) => inv.total)) })) },
        ...(DESK.pricing
          ? [
              { label: 'Gross profit', icon: 'tag', value: money(profitOn(new Date())), note: `${money(sum(days, profitOn))} this week, after returns`, trend: days.map(profitOn) },
              { label: 'Stock at cost', icon: 'box', value: money(atCost), note: `${plural(pieces, 'piece')} in stock`, trend: days.map(() => atCost) },
            ]
          : [
              { label: 'This week', icon: 'bill', value: money(week), note: `${sum(days, (d) => billsOn(d).length)} bills in 7 days`, trend: days.map((_, i) => sum(days.slice(0, i + 1), salesOn)) },
              { label: 'Units in stock', icon: 'box', value: String(pieces), note: `${items.length} items`, trend: days.map(() => pieces) },
            ]),
        { label: 'Running low', icon: 'bell', value: String(low.length + out.length), note: out.length ? `${out.length} out of stock` : low.length ? 'at their reorder level' : 'All well stocked', tone: out.length ? 'bad' : low.length ? 'warn' : 'good', trend: days.map(() => low.length + out.length) },
      ]}
      trend={{
        title: 'Sales by day',
        total: money(week),
        note: 'last seven days',
        labels: days.map((d) => d.toLocaleDateString(DESK.locale, { weekday: 'short' })),
        series: [{ name: 'Sales', values: days.map(salesOn) }],
        stacks: methods.length > 1 ? methods.map((m) => ({ name: m, values: days.map((d) => sum(billsOn(d).filter((inv) => inv.payment === m), (inv) => inv.total)) })) : undefined,
      }}
      share={{
        title: 'Stock',
        center: `${stocked}%`,
        caption: 'well stocked',
        parts: [
          { name: 'In stock', value: fine, note: 'well stocked' },
          { name: 'Running low', value: low.length, note: 'at the reorder level' },
          { name: 'Out of stock', value: out.length, note: 'none left' },
        ],
      }}
      list={{
        title: 'Latest bills',
        link: { href: '#/invoices', label: 'All bills' },
        columns: ['Customer', 'Payment', 'Total'],
        empty: 'No bills yet. Make one in Billing.',
        rows: invoices.slice(0, 6).map((inv) => {
          const back = sum(returns.filter((r) => r.invoiceId === inv.id), (r) => r.amount);
          return {
            id: inv.id,
            name: inv.customer.name || 'Walk-in',
            sub: `${inv.number} · ${dayKey(inv.at) === today ? timeOf(inv.at) : new Date(inv.at).toLocaleDateString(DESK.locale, { day: 'numeric', month: 'short' })} · ${plural(inv.lines.reduce((n, l) => n + l.qty, 0), 'item')}`,
            value: money(inv.total),
            short: brief(inv.total),
            amount: inv.total,
            status: back > 0 ? { label: 'Returned', tone: 'warn' } : { label: inv.payment, tone: 'good' },
          };
        }),
      }}
      side={{
        title: 'Running low',
        link: { href: '#/inventory', label: 'Inventory' },
        empty: 'Everything is well stocked.',
        items: lowest.slice(0, 5).map((item) => ({ id: item.id, mark: String(item.stock), name: item.name, sub: `${item.category || 'Item'} · reorder at ${reorderAt(item)}`, value: item.stock < 1 ? 'Out' : `${item.stock} left` })),
      }}
    />
  );
}
