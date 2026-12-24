import { useState } from 'react';
import { DESK } from '../config.js';
import { changeDue, lineAmount, totals } from '../billing.js';
import { desk, useDesk } from '../store.js';
import { money } from '../format.js';
import { Icon } from '../icons.jsx';
import Chips from '../Chips.jsx';
import Receipt from '../Receipt.jsx';

const NO_CUSTOMER = { name: '', phone: '', email: '' };
const NO_DISCOUNT = { type: 'percent', value: '' };

/** A new bill: pick items, edit each line's price and quantity, discount, tax, payment and change, then save it. */
export default function Billing() {
  const { items } = useDesk();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [lines, setLines] = useState([]);
  const [discount, setDiscount] = useState(NO_DISCOUNT);
  const [customer, setCustomer] = useState(NO_CUSTOMER);
  const [payment, setPayment] = useState(DESK.payments[0]);
  const [received, setReceived] = useState('');
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState(null);

  const sum = totals(lines, DESK.discount ? discount : null, DESK.tax.rate);
  const cash = payment === 'Cash';
  const change = cash && received !== '' ? changeDue(sum.total, received) : null;
  const wanted = query.trim().toLowerCase();
  const shown = items.filter((item) => (!category || item.category === category) && `${item.name} ${item.category}`.toLowerCase().includes(wanted));

  const begin = () => {
    setSaved(null);
    setProblem('');
  };
  const add = (item) => {
    begin();
    setLines((all) =>
      all.some((line) => line.itemId === item.id)
        ? all.map((line) => (line.itemId === item.id ? { ...line, qty: Math.min(Number(line.qty) + 1, item.stock) } : line))
        : [...all, { itemId: item.id, name: item.name, price: item.price, cost: item.cost, qty: 1 }],
    );
  };
  const edit = (itemId, key, value) => {
    begin();
    setLines((all) => all.map((line) => (line.itemId === itemId ? { ...line, [key]: value } : line)));
  };
  const drop = (itemId) => setLines((all) => all.filter((line) => line.itemId !== itemId));

  const save = () => {
    const result = desk.saveInvoice({
      lines: lines.map((line) => ({ ...line, price: line.price === '' ? '' : Number(line.price), qty: Number(line.qty) })),
      discount: DESK.discount ? { type: discount.type, value: Number(discount.value) || 0 } : null,
      customer,
      payment,
      received: cash ? received : sum.total,
    });
    if (result.problem) {
      setProblem(result.problem);
      return;
    }
    setSaved(result.invoice);
    setLines([]);
    setDiscount(NO_DISCOUNT);
    setCustomer(NO_CUSTOMER);
    setReceived('');
    setProblem('');
  };

  return (
    <>
      <header className="head">
        <div>
          <h1>Billing</h1>
          <p>Pick the items, check the bill, then save the invoice.</p>
        </div>
      </header>

      {saved && <Receipt key={saved.id} invoice={saved} />}

      <div className="split desk-billing">
        <section className="card stack" aria-label="Bill">
          <h2>Bill</h2>
          {lines.length === 0 ? (
            <p className="empty">No items on the bill yet. Pick them from the list.</p>
          ) : (
            <table className="desk-lines">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Price</th>
                  <th>Qty</th>
                  <th className="num">Amount</th>
                  <th>
                    <span className="sr-only">Take off</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => {
                  const stock = items.find((item) => item.id === line.itemId)?.stock ?? 0;
                  return (
                    <tr key={line.itemId}>
                      <td>{line.name}</td>
                      <td>
                        <label>
                          <span className="sr-only">Price of {line.name}</span>
                          <input type="number" min="0" step="0.01" inputMode="decimal" value={line.price} onChange={(e) => edit(line.itemId, 'price', e.target.value)} />
                        </label>
                      </td>
                      <td>
                        <label>
                          <span className="sr-only">Quantity of {line.name}</span>
                          <input type="number" min="1" max={stock} step="1" inputMode="numeric" value={line.qty} onChange={(e) => edit(line.itemId, 'qty', e.target.value)} />
                        </label>
                      </td>
                      <td className="num">{money(lineAmount(line))}</td>
                      <td>
                        <button type="button" className="quiet" aria-label={`Take ${line.name} off the bill`} onClick={() => drop(line.itemId)}>
                          <Icon name="close" size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {DESK.discount && (
            <div className="fields">
              <label>
                Discount
                <select value={discount.type} onChange={(e) => setDiscount({ ...discount, type: e.target.value })}>
                  <option value="percent">Percentage (%)</option>
                  <option value="fixed">Fixed amount</option>
                </select>
              </label>
              <label>
                {discount.type === 'percent' ? 'Discount %' : 'Discount amount'}
                <input type="number" min="0" step="0.01" inputMode="decimal" placeholder="0" value={discount.value} onChange={(e) => setDiscount({ ...discount, value: e.target.value })} />
              </label>
            </div>
          )}

          <ul className="desk-figures">
            <li>
              <span>Subtotal</span>
              <strong>{money(sum.subtotal)}</strong>
            </li>
            {sum.discount > 0 && (
              <li>
                <span>Discount</span>
                <strong>-{money(sum.discount)}</strong>
              </li>
            )}
            {DESK.tax.rate > 0 && (
              <li>
                <span>
                  {DESK.tax.name} ({DESK.tax.rate}%)
                </span>
                <strong>{money(sum.tax)}</strong>
              </li>
            )}
          </ul>
          <div className="total">
            <span>Total</span>
            <span>{money(sum.total)}</span>
          </div>

          <h3>Customer and payment</h3>
          <div className="fields">
            <label>
              Customer name
              <input value={customer.name} autoComplete="off" onChange={(e) => setCustomer({ ...customer, name: e.target.value })} />
            </label>
            <label>
              Phone
              <input type="tel" inputMode="tel" value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} />
            </label>
            {DESK.email && (
              <label>
                Email
                <input type="email" value={customer.email} onChange={(e) => setCustomer({ ...customer, email: e.target.value })} />
              </label>
            )}
            <label>
              Paid by
              <select value={payment} onChange={(e) => setPayment(e.target.value)}>
                {DESK.payments.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            {cash && (
              <label>
                Amount received
                <input type="number" min="0" step="0.01" inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} />
              </label>
            )}
          </div>
          {change !== null && (
            <p className={change < 0 ? 'desk-change short' : 'desk-change'}>{change < 0 ? `Short by ${money(-change)}` : `Change to give: ${money(change)}`}</p>
          )}
          {problem && (
            <p className="desk-problem" role="alert">
              {problem}
            </p>
          )}
          <div className="actions">
            <button type="button" className="primary" onClick={save} disabled={!lines.length}>
              Save invoice
            </button>
            {lines.length > 0 && (
              <button type="button" className="quiet" onClick={() => setLines([])}>
                Start again
              </button>
            )}
          </div>
        </section>

        <aside className="card stack" aria-label="Items">
          <h2>Items</h2>
          <input type="search" aria-label="Search items" placeholder="Search items" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Chips items={items} chosen={category} onChoose={setCategory} />
          {shown.length === 0 ? (
            <p className="empty">{items.length ? 'No item matches that search.' : 'No items yet. Add them in Inventory.'}</p>
          ) : (
            <div className="stack desk-items">
              {shown.map((item) => {
                const onBill = lines.find((line) => line.itemId === item.id);
                const full = item.stock < 1 || (onBill && Number(onBill.qty) >= item.stock);
                return (
                  <button type="button" className="desk-pick" key={item.id} disabled={full} title={full ? 'No more in stock' : `Add ${item.name} to the bill`} onClick={() => add(item)}>
                    <span className="desk-pick-text">
                      <strong>{item.name}</strong>
                      <small>
                        {money(item.price)} · {item.stock < 1 ? 'out of stock' : `${item.stock} in stock`}
                      </small>
                    </span>
                    <Icon name="plus" size={16} />
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
