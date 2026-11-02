const form = document.getElementById('form');
const rows = document.getElementById('rows');
const message = document.getElementById('message');

// The date picker gives yyyy-mm-dd; guests here read dates as dd/mm/yyyy.
function toLocalDate(value) {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

function showDate(value) {
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function addRow(booking) {
  const row = document.createElement('tr');
  for (const text of [booking.guest, showDate(booking.checkIn), showDate(booking.checkOut), `£${Number(booking.total).toFixed(2)}`]) {
    const cell = document.createElement('td');
    cell.textContent = text;
    row.append(cell);
  }
  rows.append(row);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  message.textContent = '';
  const response = await fetch('/api/bookings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      guest: document.getElementById('guest').value,
      checkIn: toLocalDate(document.getElementById('date').value),
      nights: document.getElementById('nights').value,
    }),
  });
  const body = await response.json();
  if (!response.ok) {
    message.textContent = body.error;
    return;
  }
  addRow(body);
  form.reset();
});

async function load() {
  const response = await fetch('/api/bookings');
  for (const booking of await response.json()) {
    addRow(booking);
  }
}

load();
