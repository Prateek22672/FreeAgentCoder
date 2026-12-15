import { useState } from 'react';
import { DESK } from '../config.js';
import { desk, useDesk } from '../store.js';
import { money } from '../format.js';
import { Icon } from '../icons.jsx';

const BLANK = { name: '', category: '', price: '', stock: '' };

function ItemForm({ start, label, onSave, onCancel }) {
  const [form, setForm] = useState(start);
  const [problem, setProblem] = useState('');
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    const result = onSave(form);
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
        <label>
          Price
          <input type="number" min="0" step="0.01" inputMode="decimal" required value={form.price} onChange={set('price')} />
        </label>
        <label>
          In stock
          <input type="number" min="0" step="1" inputMode="numeric" required value={form.stock} onChange={set('stock')} />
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

function stockBadge(stock) {
  if (stock < 1) return <span className="badge bad">Out of stock</span>;
  if (stock <= DESK.lowStock) return <span className="badge warn">{stock} left</span>;
  return <span className="badge good">{stock} in stock</span>;
}

/** The items for sale: their price and stock, added, edited and counted here; every change goes in the activity log. */
export default function Inventory() {
  const { items } = useDesk();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [query, setQuery] = useState('');

  const wanted = query.trim().toLowerCase();
  const shown = items.filter((item) => `${item.name} ${item.category}`.toLowerCase().includes(wanted));
  const units = items.reduce((n, item) => n + item.stock, 0);
  const value = items.reduce((n, item) => n + item.stock * item.price, 0);
  const low = items.filter((item) => item.stock <= DESK.lowStock).length;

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

      <section className="card stack">
        <input type="search" aria-label="Search the inventory" placeholder="Search the inventory" value={query} onChange={(e) => setQuery(e.target.value)} />
        {shown.length === 0 ? (
          <p className="empty">{items.length ? 'No item matches that search.' : 'No items yet. Add the first one.'}</p>
        ) : (
          <table className="desk-cards">
            <thead>
              <tr>
                <th>Item</th>
                <th>Category</th>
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
                    <td colSpan={5}>
                      <ItemForm
                        start={{ name: item.name, category: item.category, price: String(item.price), stock: String(item.stock) }}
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
                    <td className="num" data-label="Price">{money(item.price)}</td>
                    <td data-label="Stock">{stockBadge(item.stock)}</td>
                    <td>
                      <div className="desk-row-actions">
                        <button type="button" aria-label={`One less ${item.name}`} disabled={item.stock < 1} onClick={() => desk.adjustStock(item.id, -1, 'taken out by hand')}>
                          <Icon name="minus" size={16} />
                        </button>
                        <button type="button" aria-label={`One more ${item.name}`} onClick={() => desk.adjustStock(item.id, 1, 'added by hand')}>
                          <Icon name="plus" size={16} />
                        </button>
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
