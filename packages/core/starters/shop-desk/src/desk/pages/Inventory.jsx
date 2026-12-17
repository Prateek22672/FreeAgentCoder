import { useState } from 'react';
import { DESK } from '../config.js';
import { desk, reorderAt, useDesk } from '../store.js';
import { MARGIN_TYPES, marginText, money } from '../format.js';
import { priceFrom } from '../billing.js';
import Chips from '../Chips.jsx';
import { Icon } from '../icons.jsx';

/** Details every item has beyond its name, price and stock, as config.js sets them (weight, purity, code…). */
const FIELDS = DESK.itemFields ?? [];

const BLANK = { name: '', category: '', price: '', cost: '', marginType: '', marginValue: '', stock: '', reorder: '', ...Object.fromEntries(FIELDS.map((f) => [f.key, ''])) };

const formOf = (item) => ({
  name: item.name,
  category: item.category,
  price: String(item.price),
  cost: item.cost ? String(item.cost) : '',
  marginType: item.margin?.type ?? '',
  marginValue: item.margin ? String(item.margin.value) : '',
  stock: String(item.stock),
  reorder: item.reorder === null || item.reorder === undefined ? '' : String(item.reorder),
  ...Object.fromEntries(FIELDS.map((f) => [f.key, item[f.key] === null || item[f.key] === undefined ? '' : String(item[f.key])])),
});

/** A detail as the table shows it: a number with its unit, a date, or the text. */
const detailText = (field, value) => (value === null || value === undefined || value === '' ? '' : field.unit ? `${value} ${field.unit}` : String(value));

function ItemForm({ start, label, onSave, onCancel }) {
  const { margins, shopMargin } = useDesk();
  const [form, setForm] = useState(start);
  const [problem, setProblem] = useState('');
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const margin = form.marginType && form.marginValue !== '' ? { type: form.marginType, value: Number(form.marginValue) } : null;
  const selling = Number(form.cost) > 0 ? priceFrom(form.cost, margin ?? margins[form.category] ?? shopMargin ?? DESK.margin) : null;
  const submit = (e) => {
    e.preventDefault();
    const own = { stock: form.stock, reorder: form.reorder, ...Object.fromEntries(FIELDS.map((f) => [f.key, form[f.key]])) };
    const result = onSave(DESK.pricing ? { name: form.name, category: form.category, cost: form.cost, margin, price: selling ?? form.price, ...own } : { name: form.name, category: form.category, price: form.price, ...own });
    if (result?.problem) setProblem(result.problem);
  };
  return (
    <form className="stack" onSubmit={submit}>
      <div className="fields">
        <label>
          Name
          <input required value={form.name} onChange={set('name')} />
        </label>
        <label>
          Category
          <input value={form.category} onChange={set('category')} />
        </label>
        {FIELDS.map((f) => (
          <label key={f.key}>
            {f.unit ? `${f.label} (${f.unit})` : f.label}
            <input type={f.number ? 'number' : f.date ? 'date' : 'text'} min={f.number ? '0' : undefined} step={f.number ? 'any' : undefined} inputMode={f.number ? 'decimal' : undefined} value={form[f.key]} onChange={set(f.key)} />
          </label>
        ))}
        {DESK.pricing ? (
          <>
            <label>
              Cost price
              <input type="number" min="0" step="0.01" inputMode="decimal" required value={form.cost} onChange={set('cost')} />
            </label>
            <label>
              Profit margin
              <select value={form.marginType} onChange={set('marginType')}>
                <option value="">As its category</option>
                {MARGIN_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            {form.marginType && (
              <label>
                Margin
                <input type="number" min="0" step="0.01" inputMode="decimal" required value={form.marginValue} onChange={set('marginValue')} />
              </label>
            )}
            <label>
              Selling price
              <input readOnly value={selling === null ? '' : money(selling)} />
            </label>
          </>
        ) : (
          <label>
            Price
            <input type="number" min="0" step="0.01" inputMode="decimal" required value={form.price} onChange={set('price')} />
          </label>
        )}
        <label>
          In stock
          <input type="number" min="0" step="1" inputMode="numeric" required value={form.stock} onChange={set('stock')} />
        </label>
        <label>
          Reorder level
          <input type="number" min="0" step="1" inputMode="numeric" placeholder={`${DESK.lowStock} (the shop's)`} value={form.reorder} onChange={set('reorder')} />
        </label>
      </div>
      {problem && (
        <p className="desk-problem" role="alert">
          {problem}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="primary">
          {label}
        </button>
        <button type="button" className="quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** New stock that arrived: typed and added to what there is. */
function Restock({ item }) {
  const [qty, setQty] = useState('');
  const add = (e) => {
    e.preventDefault();
    desk.adjustStock(item.id, Math.floor(Number(qty)), 'new stock received');
    setQty('');
  };
  return (
    <form className="desk-restock" onSubmit={add}>
      <input type="number" min="1" step="1" inputMode="numeric" placeholder="Qty" aria-label={`New stock of ${item.name}`} value={qty} onChange={(e) => setQty(e.target.value)} />
      <button type="submit" className="quiet" disabled={!(Number(qty) >= 1)}>
        <Icon name="plus" size={16} />
        Add stock
      </button>
    </form>
  );
}

function MarginRow({ label, value, onSave }) {
  const [type, setType] = useState(value?.type ?? '');
  const [amount, setAmount] = useState(value ? String(value.value) : '');
  const submit = (e) => {
    e.preventDefault();
    onSave(type && amount !== '' ? { type, value: Number(amount) } : null);
  };
  return (
    <form className="desk-margin" onSubmit={submit}>
      <strong>{label}</strong>
      <select aria-label={`Kind of margin for ${label}`} value={type} onChange={(e) => setType(e.target.value)}>
        <option value="">As every item</option>
        {MARGIN_TYPES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
      <input type="number" min="0" step="0.01" inputMode="decimal" aria-label={`Margin for ${label}`} disabled={!type} value={amount} onChange={(e) => setAmount(e.target.value)} />
      <button type="submit">Save</button>
    </form>
  );
}

/** The profit on every item or on a category; an item's own margin (in its form) wins over both. */
function Margins() {
  const { items, margins, shopMargin } = useDesk();
  const categories = [...new Set(items.map((item) => item.category).filter(Boolean))].sort();
  const everywhere = shopMargin ?? DESK.margin;
  return (
    <details className="card">
      <summary>Profit margins (every item: {marginText(everywhere)})</summary>
      <div className="stack">
        <MarginRow label="Every item" value={everywhere} onSave={(m) => desk.setMargin('', m)} />
        {categories.map((c) => (
          <MarginRow key={c} label={c} value={margins[c]} onSave={(m) => desk.setMargin(c, m)} />
        ))}
      </div>
    </details>
  );
}

function stockBadge(item) {
  if (item.stock < 1) return <span className="badge bad">Out of stock</span>;
  if (item.stock <= reorderAt(item)) return <span className="badge warn">{item.stock} left, reorder</span>;
  return <span className="badge good">{item.stock} in stock</span>;
}

/** The items for sale: their price and stock, added, edited and counted here; every change goes in the activity log. */
export default function Inventory() {
  const { items } = useDesk();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');

  const wanted = query.trim().toLowerCase();
  const shown = items.filter((item) => (!category || item.category === category) && `${item.name} ${item.category}`.toLowerCase().includes(wanted));
  const units = items.reduce((n, item) => n + item.stock, 0);
  const value = items.reduce((n, item) => n + item.stock * item.price, 0);
  const low = items.filter((item) => item.stock <= reorderAt(item)).length;

  return (
    <>
      <header className="head">
        <div>
          <h1>Inventory</h1>
          <p>What is for sale, at what price, and how many are left.</p>
        </div>
        {!adding && (
          <button type="button" className="primary" onClick={() => setAdding(true)}>
            <Icon name="plus" size={16} />
            Add item
          </button>
        )}
      </header>

      <div className="stats">
        <div className="stat">
          <span>Items</span>
          <strong>{items.length}</strong>
        </div>
        <div className="stat">
          <span>Units in stock</span>
          <strong>{units}</strong>
        </div>
        <div className="stat">
          <span>Stock value</span>
          <strong>{money(value)}</strong>
        </div>
        <div className="stat">
          <span>Low or out</span>
          <strong>{low}</strong>
        </div>
      </div>

      {adding && (
        <section className="card stack">
          <h2>New item</h2>
          <ItemForm
            start={BLANK}
            label="Add to inventory"
            onCancel={() => setAdding(false)}
            onSave={(form) => {
              const result = desk.addItem(form);
              if (!result.problem) setAdding(false);
              return result;
            }}
          />
        </section>
      )}

      {DESK.pricing && <Margins />}

      <section className="card stack">
        <input type="search" aria-label="Search the inventory" placeholder="Search the inventory" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Chips items={items} chosen={category} onChoose={setCategory} />
        {shown.length === 0 ? (
          <p className="empty">{items.length ? 'No item matches that search.' : 'No items yet. Add the first one.'}</p>
        ) : (
          <table className="desk-cards">
            <thead>
              <tr>
                <th>Item</th>
                <th>Category</th>
                {FIELDS.map((f) => (
                  <th key={f.key}>{f.label}</th>
                ))}
                {DESK.pricing && <th className="num">Cost</th>}
                <th className="num">Price</th>
                <th>Stock</th>
                <th>
                  <span className="sr-only">Change</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((item) =>
                editing === item.id ? (
                  <tr key={item.id}>
                    <td colSpan={6 + FIELDS.length}>
                      <ItemForm
                        start={formOf(item)}
                        label="Save changes"
                        onCancel={() => setEditing(null)}
                        onSave={(form) => {
                          const result = desk.updateItem(item.id, form);
                          if (!result.problem) setEditing(null);
                          return result;
                        }}
                      />
                    </td>
                  </tr>
                ) : (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.name}</strong>
                    </td>
                    <td data-label="Category">{item.category || <small>None</small>}</td>
                    {FIELDS.map((f) => (
                      <td key={f.key} data-label={f.label}>
                        {detailText(f, item[f.key]) || <small>None</small>}
                      </td>
                    ))}
                    {DESK.pricing && (
                      <td className="num" data-label="Cost">
                        {item.cost ? money(item.cost) : <small>None</small>}
                      </td>
                    )}
                    <td className="num" data-label="Price">{money(item.price)}</td>
                    <td data-label="Stock">{stockBadge(item)}</td>
                    <td>
                      <div className="desk-row-actions">
                        <Restock item={item} />
                        <button type="button" className="quiet" onClick={() => setEditing(item.id)}>
                          <Icon name="edit" size={16} />
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
