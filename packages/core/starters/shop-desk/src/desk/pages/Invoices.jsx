import { useState } from 'react';
import { DESK } from '../config.js';
import { useDesk } from '../store.js';
import { money, when } from '../format.js';
import { downloadPdf, emailInvoice, emailReady, whatsappLink } from '../share.js';
import { Icon } from '../icons.jsx';

function InvoiceView({ invoice, returns, onClose }) {
  const back = returns.filter((r) => r.invoiceId === invoice.id);
  return (
    <div className="overlay" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog stack" role="dialog" aria-modal="true" aria-label={`Invoice ${invoice.number}`}>
        <div className="head">
          <div>
            <h2>{DESK.name}</h2>
            {[DESK.details?.address, DESK.details?.phone].some(Boolean) && <p>{[DESK.details.address, DESK.details.phone].filter(Boolean).join(' · ')}</p>}
            {DESK.details?.taxId && (
              <p>
                {invoice.taxName === 'GST' ? 'GSTIN' : 'Tax ID'}: {DESK.details.taxId}
              </p>
            )}
            <p>
              Invoice {invoice.number} · {when(invoice.at)}
            </p>
          </div>
        </div>
        {(invoice.customer.name || invoice.customer.phone || invoice.customer.email) && (
          <p>{[invoice.customer.name, invoice.customer.phone, invoice.customer.email].filter(Boolean).join(' · ')}</p>
        )}
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th className="num">Price</th>
              <th className="num">Qty</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((line) => (
              <tr key={line.itemId}>
                <td>{line.name}</td>
                <td className="num">{money(line.price)}</td>
                <td className="num">{line.qty}</td>
                <td className="num">{money(line.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="desk-figures">
          <li>
            <span>Subtotal</span>
            <strong>{money(invoice.subtotal)}</strong>
          </li>
          {invoice.discount.amount > 0 && (
            <li>
              <span>Discount{invoice.discount.type === 'percent' ? ` (${invoice.discount.value}%)` : ''}</span>
              <strong>-{money(invoice.discount.amount)}</strong>
            </li>
          )}
          {invoice.taxRate > 0 && (
            <li>
              <span>
                {invoice.taxName} ({invoice.taxRate}%)
              </span>
              <strong>{money(invoice.tax)}</strong>
            </li>
          )}
          <li>
            <span>Paid by {invoice.payment}</span>
            <strong>{money(invoice.received)}</strong>
          </li>
          {invoice.change > 0 && (
            <li>
              <span>Change</span>
              <strong>{money(invoice.change)}</strong>
            </li>
          )}
        </ul>
        <div className="total">
          <span>Total</span>
          <span>{money(invoice.total)}</span>
        </div>
        {back.map((r) => (
          <p key={r.id} className="note">
            Returned on {when(r.at)}: {r.lines.map((l) => `${l.name} x ${l.qty}`).join(', ')}. Refund {money(r.amount)} by {r.method}.
          </p>
        ))}
        <div className="actions">
          <button type="button" onClick={() => downloadPdf(invoice)}>
            <Icon name="download" size={16} />
            PDF
          </button>
          <button type="button" onClick={() => window.print()}>
            <Icon name="print" size={16} />
            Print
          </button>
          <button type="button" className="quiet" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/** Saved invoices: open, print, share on WhatsApp or email to the customer. */
export default function Invoices() {
  const { invoices, returns } = useDesk();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(null);
  const [message, setMessage] = useState(null);

  const wanted = query.trim().toLowerCase();
  const shown = invoices.filter((inv) => `${inv.number} ${inv.customer.name} ${inv.customer.phone} ${inv.customer.email}`.toLowerCase().includes(wanted));
  const sales = invoices.reduce((n, inv) => n + inv.total, 0);
  const refunds = returns.reduce((n, r) => n + r.amount, 0);
  const opened = invoices.find((inv) => inv.id === open);

  const email = async (invoice) => {
    setMessage({ ok: true, text: `Sending ${invoice.number}…` });
    const result = await emailInvoice(invoice);
    setMessage({ ok: result.ok, text: result.message });
  };

  return (
    <>
      <header className="head">
        <div>
          <h1>Invoices</h1>
          <p>Every saved bill, newest first.</p>
        </div>
        <a className="btn primary" href="#/billing">
          <Icon name="plus" size={16} />
          New bill
        </a>
      </header>

      <div className="stats">
        <div className="stat">
          <span>Invoices</span>
          <strong>{invoices.length}</strong>
        </div>
        <div className="stat">
          <span>Sales</span>
          <strong>{money(sales)}</strong>
        </div>
        <div className="stat">
          <span>Refunded</span>
          <strong>{money(refunds)}</strong>
        </div>
      </div>

      {message && (
        <p className={message.ok ? 'note' : 'desk-problem'} role="status">
          {message.text}
        </p>
      )}
      {DESK.email && !emailReady && invoices.length > 0 && (
        <p className="note">Email opens your mail app for now. To send invoices straight from here, add the EmailJS keys to the .env file.</p>
      )}

      <section className="card stack">
        <input type="search" aria-label="Search invoices" placeholder="Search by number, name or phone" value={query} onChange={(e) => setQuery(e.target.value)} />
        {shown.length === 0 ? (
          <p className="empty">{invoices.length ? 'No invoice matches that search.' : 'No invoices yet. Save a bill on the Billing screen.'}</p>
        ) : (
          <table className="desk-cards">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Date</th>
                <th>Customer</th>
                <th className="num">Total</th>
                <th>Paid by</th>
                <th>
                  <span className="sr-only">Share</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((inv) => {
                const returned = returns.some((r) => r.invoiceId === inv.id);
                return (
                  <tr key={inv.id}>
                    <td>
                      <strong>{inv.number}</strong> {returned && <span className="badge warn">Returns</span>}
                    </td>
                    <td data-label="Date">{when(inv.at)}</td>
                    <td data-label="Customer">{inv.customer.name || <small>Walk-in</small>}</td>
                    <td className="num" data-label="Total">{money(inv.total)}</td>
                    <td data-label="Paid by">{inv.payment}</td>
                    <td>
                      <div className="desk-row-actions">
                        <button type="button" onClick={() => setOpen(inv.id)}>
                          <Icon name="invoice" size={16} />
                          View
                        </button>
                        <button type="button" onClick={() => downloadPdf(inv)}>
                          <Icon name="download" size={16} />
                          PDF
                        </button>
                        {DESK.whatsapp && (
                          <a className="btn" href={whatsappLink(inv)} target="_blank" rel="noreferrer">
                            <Icon name="share" size={16} />
                            WhatsApp
                          </a>
                        )}
                        {DESK.email && (
                          <button type="button" disabled={!inv.customer.email} title={inv.customer.email ? `Email ${inv.customer.email}` : 'No email address on this invoice'} onClick={() => email(inv)}>
                            <Icon name="mail" size={16} />
                            Email
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {opened && <InvoiceView invoice={opened} returns={returns} onClose={() => setOpen(null)} />}
    </>
  );
}
