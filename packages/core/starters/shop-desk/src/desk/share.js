import { DESK } from './config.js';
import { money, phoneDigits, when } from './format.js';

/** The invoice as plain text, for WhatsApp and email. */
export function invoiceText(invoice) {
  const rows = invoice.lines.map((line) => `${line.name} x ${line.qty} = ${money(line.amount)}`);
  return [
    `${DESK.name}: invoice ${invoice.number}`,
    when(invoice.at),
    invoice.customer.name ? `For ${invoice.customer.name}` : '',
    '',
    ...rows,
    '',
    `Subtotal ${money(invoice.subtotal)}`,
    invoice.discount.amount ? `Discount -${money(invoice.discount.amount)}` : '',
    invoice.taxRate ? `${invoice.taxName} ${invoice.taxRate}% ${money(invoice.tax)}` : '',
    `Total ${money(invoice.total)} (${invoice.payment})`,
    '',
    'Thank you!',
  ]
    .filter((line, i, all) => line !== '' || (all[i - 1] ?? '') !== '')
    .join('\n');
}

/** A WhatsApp link with the invoice typed in: to the customer's number, or a contact chosen in WhatsApp. */
export function whatsappLink(invoice) {
  const to = phoneDigits(invoice.customer.phone);
  return `https://wa.me/${to}?text=${encodeURIComponent(invoiceText(invoice))}`;
}

const keys = {
  service: import.meta.env?.VITE_EMAILJS_SERVICE_ID,
  template: import.meta.env?.VITE_EMAILJS_TEMPLATE_ID,
  publicKey: import.meta.env?.VITE_EMAILJS_PUBLIC_KEY,
};

/** Whether invoices are emailed from the desk (the EmailJS keys are set in .env), not through the mail app. */
export const emailReady = Boolean(keys.service && keys.template && keys.publicKey);

/**
 * Emails the invoice to the customer's address: through EmailJS when its keys are in .env (its template gets
 * to_email, to_name, invoice_number, invoice_total, invoice_text and shop_name), else by opening the mail app.
 */
export async function emailInvoice(invoice) {
  const to = invoice.customer.email;
  if (!to) return { ok: false, message: 'This invoice has no email address.' };
  if (!emailReady) {
    const subject = encodeURIComponent(`${DESK.name}: invoice ${invoice.number}`);
    window.location.href = `mailto:${encodeURIComponent(to)}?subject=${subject}&body=${encodeURIComponent(invoiceText(invoice))}`;
    return { ok: true, message: `Opened your mail app with invoice ${invoice.number} for ${to}.` };
  }
  try {
    const response = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: keys.service,
        template_id: keys.template,
        user_id: keys.publicKey,
        template_params: {
          to_email: to,
          to_name: invoice.customer.name || 'Customer',
          invoice_number: invoice.number,
          invoice_total: money(invoice.total),
          invoice_text: invoiceText(invoice),
          shop_name: DESK.name,
        },
      }),
    });
    return response.ok ? { ok: true, message: `Invoice ${invoice.number} emailed to ${to}.` } : { ok: false, message: `Not sent: ${(await response.text()) || response.status}` };
  } catch {
    return { ok: false, message: 'Not sent: there is no connection to the email service.' };
  }
}
