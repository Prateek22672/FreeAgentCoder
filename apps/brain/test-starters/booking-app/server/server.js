const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const CLIENT = path.join(__dirname, '..', 'client');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const PRICE_PER_NIGHT = 80;
const DAY = 24 * 60 * 60 * 1000;

const bookings = [];

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function createBooking(body) {
  const checkIn = new Date(body.checkIn);
  const nights = Number(body.nights);
  const booking = {
    id: bookings.length + 1,
    guest: body.guest,
    check_in: checkIn.toISOString(),
    check_out: new Date(checkIn.getTime() + nights * DAY).toISOString(),
    nights,
    total_price: nights * PRICE_PER_NIGHT,
  };
  bookings.push(booking);
  return booking;
}

const server = http.createServer((req, res) => {
  if (req.url === '/api/bookings' && req.method === 'GET') {
    return send(res, 200, bookings);
  }
  if (req.url === '/api/bookings' && req.method === 'POST') {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      try {
        send(res, 201, createBooking(JSON.parse(raw)));
      } catch (error) {
        console.error(error);
        send(res, 500, { error: 'Something went wrong' });
      }
    });
    return;
  }

  const file = req.url === '/' ? 'index.html' : req.url.slice(1);
  const full = path.join(CLIENT, file);
  if (!full.startsWith(CLIENT) || !fs.existsSync(full)) {
    res.writeHead(404);
    return res.end('Not found');
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(full)] || 'text/plain' });
  res.end(fs.readFileSync(full));
});

server.listen(5050, () => {
  console.log('Bookings on http://localhost:5050');
});
