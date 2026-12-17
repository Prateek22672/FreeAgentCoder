/**
 * The invoice as a PDF file, written here: no library, so nothing to install and nothing to break. It uses the reader's
 * built-in Helvetica, which has no rupee sign, so that prints as Rs. Plain functions, tested by billing.test.js.
 */

const PLAIN = { '₹': 'Rs.', '€': 'EUR ', ' ': ' ', ' ': ' ', '–': '-', '—': '-', '’': "'", '‘': "'", '“': '"', '”': '"' };
const plain = (text) => String(text ?? '').replace(/[^\x20-\x7e\xa1-\xff]/g, (c) => PLAIN[c] ?? '?');

/** Helvetica's widths (per 1000) for what a right-aligned figure holds. */
const WIDTHS = { ' ': 278, '.': 278, ',': 278, '-': 333, '(': 333, ')': 333, '%': 889, R: 722, s: 500, E: 667, U: 722, A: 667, D: 722, i: 222, l: 222, I: 278 };
const width = (text, size) => ([...text].reduce((n, c) => n + (WIDTHS[c] ?? 556), 0) * size) / 1000;

const LEFT = 48;
const RIGHT = 547;

/** shop: { name, address, phone, taxId }; show: { money, when }. The file as a string with one byte a character. */
export function invoicePdf(invoice, shop, show) {
  const pages = [];
  let ops = [];
  let y = 794;
  const write = (value, x, size = 10, bold = false) => ops.push(`BT /F${bold ? 2 : 1} ${size} Tf ${x.toFixed(2)} ${y} Td (${plain(value).replace(/[\\()]/g, '\\$&')}) Tj ET`);
  const writeRight = (value, edge, size, bold) => write(value, edge - width(plain(value), size ?? 10), size, bold);
  const rule = () => ops.push(`0.75 w 0.8 G ${LEFT} ${y} m ${RIGHT} ${y} l S 0 G`);
  const down = (by) => {
    y -= by;
    if (y < 70) {
      pages.push(ops.join('\n'));
      ops = [];
      y = 794;
    }
  };

  write(shop.name, LEFT, 20, true);
  writeRight(invoice.taxRate > 0 ? 'TAX INVOICE' : 'INVOICE', RIGHT, 13, true);
  down(18);
  write(shop.address, LEFT);
  writeRight(invoice.number, RIGHT, 10, true);
  down(14);
  write(shop.phone, LEFT);
  writeRight(show.when(invoice.at), RIGHT);
  down(14);
  if (shop.taxId) write(`${invoice.taxName === 'GST' ? 'GSTIN' : 'Tax ID'}: ${shop.taxId}`, LEFT);
  down(24);
  const to = [invoice.customer.name, invoice.customer.phone].filter(Boolean).join(', ');
  write(`Billed to: ${to || 'Walk-in customer'}`, LEFT);
  down(22);
  write('Item', LEFT, 10, true);
  writeRight('Price', 390, 10, true);
  writeRight('Qty', 440, 10, true);
  writeRight('Amount', RIGHT, 10, true);
  down(8);
  rule();
  for (const line of invoice.lines) {
    down(18);
    let name = plain(line.name);
    if (width(name, 10) > 260) {
      while (width(`${name}...`, 10) > 260) name = name.slice(0, -1);
      name += '...';
    }
    write(name, LEFT);
    writeRight(show.money(line.price), 390);
    writeRight(String(line.qty), 440);
    writeRight(show.money(line.amount), RIGHT);
  }
  down(10);
  rule();
  const figure = (label, value, bold = false) => {
    down(bold ? 22 : 16);
    write(label, 340, bold ? 13 : 10, bold);
    writeRight(value, RIGHT, bold ? 13 : 10, bold);
  };
  figure('Subtotal', show.money(invoice.subtotal));
  if (invoice.discount.amount > 0) figure(`Discount${invoice.discount.type === 'percent' ? ` (${invoice.discount.value}%)` : ''}`, `-${show.money(invoice.discount.amount)}`);
  if (invoice.taxRate > 0) figure(`${invoice.taxName} (${invoice.taxRate}%)`, show.money(invoice.tax));
  figure('Total', show.money(invoice.total), true);
  figure(`Paid by ${invoice.payment}`, show.money(invoice.received));
  if (invoice.change > 0) figure('Change', show.money(invoice.change));
  down(40);
  write('Thank you for shopping with us.', LEFT);
  pages.push(ops.join('\n'));

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  pages.forEach((content, i) => {
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });
  let file = '%PDF-1.4\n';
  const at = objects.map((body, i) => {
    const offset = file.length;
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
  return `${file}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
}

export const pdfBytes = (pdf) => Uint8Array.from(pdf, (c) => c.charCodeAt(0) & 255);
