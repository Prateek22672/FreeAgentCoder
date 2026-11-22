/**
 * An existing app to upgrade: a small shop's billing page in one App.jsx, as people bring them (no TypeScript, no
 * tests, no node_modules). Our own, after the shape of a tester's project (22 Nov): asked to split it into screens and
 * add invoices, returns and email, the agent wrote the screens and App.jsx with props that did not match, the build
 * passed, and every sale, stock change and return threw. Nothing before a release had tried an upgrade.
 */
export const DESK_SEED: Record<string, string> = {
    'package.json': `{
  "name": "bangle-box",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.3.1",
    "vite": "^5.4.10"
  }
}
`,
    'vite.config.js': `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({ plugins: [react()] });
`,
    'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Bangle Box</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
`,
    'src/main.jsx': `import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')).render(<App />);
`,
    'src/data.js': `export const ITEMS = [
  { id: 'b1', name: 'Gold-plated bangle pair', category: 'Bangles', price: 1450, stock: 12 },
  { id: 'b2', name: 'Kundan bangle set', category: 'Bangles', price: 2200, stock: 6 },
  { id: 'e1', name: 'Jhumka earrings', category: 'Earrings', price: 890, stock: 20 },
  { id: 'e2', name: 'Stud earrings', category: 'Earrings', price: 450, stock: 35 },
  { id: 'n1', name: 'Temple necklace', category: 'Necklaces', price: 3600, stock: 4 },
  { id: 'r1', name: 'Adjustable ring', category: 'Rings', price: 380, stock: 40 },
];
`,
    'src/App.jsx': `import React, { useEffect, useState } from 'react';
import { ITEMS } from './data';

const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

export default function App() {
  const [items, setItems] = useState(() => load('bb_items', ITEMS));
  const [cart, setCart] = useState([]);
  const [sales, setSales] = useState(() => load('bb_sales', []));
  const [query, setQuery] = useState('');

  useEffect(() => localStorage.setItem('bb_items', JSON.stringify(items)), [items]);
  useEffect(() => localStorage.setItem('bb_sales', JSON.stringify(sales)), [sales]);

  const shown = items.filter((item) => item.name.toLowerCase().includes(query.toLowerCase()));
  const total = cart.reduce((sum, line) => sum + line.price * line.qty, 0);

  const add = (item) => {
    setCart((lines) => {
      const found = lines.find((line) => line.id === item.id);
      if (found) return lines.map((line) => (line.id === item.id ? { ...line, qty: line.qty + 1 } : line));
      return [...lines, { id: item.id, name: item.name, price: item.price, qty: 1 }];
    });
  };

  const completeSale = () => {
    if (!cart.length) return;
    setItems((all) => all.map((item) => {
      const line = cart.find((l) => l.id === item.id);
      return line ? { ...item, stock: item.stock - line.qty } : item;
    }));
    setSales((all) => [{ id: 'S' + (all.length + 1001), at: new Date().toISOString(), lines: cart, total }, ...all]);
    setCart([]);
  };

  return (
    <div className="page">
      <header>
        <h1>Bangle Box</h1>
        <span>{sales.length} sales today</span>
      </header>
      <main>
        <section>
          <h2>Items</h2>
          <input aria-label="Search items" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
          <ul>
            {shown.map((item) => (
              <li key={item.id}>
                <span>{item.name}</span>
                <span>Rs {item.price}</span>
                <span>{item.stock} in stock</span>
                <button type="button" disabled={item.stock < 1} onClick={() => add(item)}>Add</button>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2>Bill</h2>
          {cart.length === 0 ? <p>No items yet.</p> : (
            <ul>
              {cart.map((line) => (
                <li key={line.id}>{line.name} x {line.qty} = Rs {line.price * line.qty}</li>
              ))}
            </ul>
          )}
          <p>Total: Rs {total}</p>
          <button type="button" onClick={completeSale} disabled={!cart.length}>Complete sale</button>
        </section>
      </main>
    </div>
  );
}
`,
    'src/styles.css': `body { margin: 0; font-family: system-ui, sans-serif; background: #f6f6f4; color: #222; }
.page { max-width: 960px; margin: 0 auto; padding: 16px; }
header { display: flex; justify-content: space-between; align-items: baseline; }
main { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
li { display: flex; gap: 12px; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #ddd; }
@media (max-width: 700px) { main { grid-template-columns: 1fr; } }
`,
};
