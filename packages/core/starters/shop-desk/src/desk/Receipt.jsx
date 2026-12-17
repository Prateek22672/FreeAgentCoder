import { useState } from 'react';
import { DESK } from './config.js';
import { money, phoneDigits } from './format.js';
import { canSharePdf, downloadPdf, sharePdf, whatsappLink } from './share.js';
import { Icon } from './icons.jsx';

/** A saved bill, ready to hand over: its PDF, and WhatsApp to the number typed (Enter sends). */
export default function Receipt({ invoice }) {
  const [phone, setPhone] = useState(invoice.customer.phone);
  const [problem, setProblem] = useState('');
  const send = (e) => {
    e.preventDefault();
    if (phoneDigits(phone).length < 10) {
      setProblem("Type the customer's phone number, with at least 10 digits.");
      return;
    }
    setProblem('');
    window.open(whatsappLink(invoice, phone), '_blank', 'noopener');
  };
  return (
    <div className="card stack" role="status">
      <p>
        Saved invoice <strong>{invoice.number}</strong> for {money(invoice.total)}
        {invoice.change > 0 ? `, change ${money(invoice.change)}` : ''}.
      </p>
      <div className="actions">
        <button type="button" onClick={() => downloadPdf(invoice)}>
          <Icon name="download" size={16} />
          Download PDF
        </button>
        {canSharePdf() && (
          <button type="button" onClick={() => sharePdf(invoice)}>
            <Icon name="share" size={16} />
            Share PDF
          </button>
        )}
        <a className="btn" href="#/invoices">
          See invoices
        </a>
      </div>
      {DESK.whatsapp && (
        <form className="desk-send" onSubmit={send}>
          <label>
            Customer's WhatsApp number
            <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <button type="submit" className="primary">
            Send receipt on WhatsApp
          </button>
        </form>
      )}
      {DESK.whatsapp && <small>WhatsApp opens with the receipt typed in. To send the PDF file itself, share it or attach the downloaded one.</small>}
      {problem && (
        <p className="desk-problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
