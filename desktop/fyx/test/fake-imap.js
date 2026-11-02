'use strict';

/**
 * A little server that answers the way Gmail's IMAP does, for the tests. It keeps the commands it was sent, so a test can
 * say that only reading ones were used.
 */

const net = require('node:net');

const PLAIN = ['From: =?utf-8?B?TWF5YSBSYW8=?= <maya@example.com>', 'Subject: =?utf-8?Q?Lunch_on_Friday=3F?=', 'Message-ID: <m1@example.com>', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: quoted-printable', '', 'Shall we meet at noon? Caf=C3=A9 by the park.', 'Maya'].join('\r\n');
const PARTS = ['From: "Joaquin Diaz" <joaquin@example.com>', 'Subject: Invoice', 'Content-Type: multipart/alternative; boundary="xx"', '', '--xx', 'Content-Type: text/html; charset=utf-8', '', '<html><head><style>p{color:red}</style></head><body><p>Hello <b>there</b> &amp; welcome</p><script>alert(1)</script></body></html>', '--xx--'].join('\r\n');
const ONLY_PAGE = ['From: news@example.com', 'Subject: News', 'Content-Type: text/html; charset=iso-8859-1', 'Content-Transfer-Encoding: base64', '', Buffer.from('<p>Café news</p>', 'latin1').toString('base64')].join('\r\n');

const MAILS = [
    { uid: 11, flags: '\\Seen', date: '30-Oct-2026 09:15:00 +0000', id: '1790000000000000001', raw: ONLY_PAGE },
    { uid: 12, flags: '\\Seen', date: '31-Oct-2026 16:40:00 +0000', id: '1790000000000000002', raw: PARTS },
    { uid: 13, flags: '', date: '02-Nov-2026 08:05:00 +0000', id: '1790000000000000003', raw: PLAIN },
];

function fakeImap({ user = 'maya@example.com', password = 'abcd efgh ijkl mnop', mails = MAILS } = {}) {
    const commands = [];
    const server = net.createServer((socket) => {
        let held = '';
        const say = (text) => socket.write(`${text}\r\n`);
        const send = (seq, mail, cap) => {
            const raw = Buffer.from(mail.raw, 'latin1').subarray(0, cap);
            socket.write(`* ${seq} FETCH (UID ${mail.uid} FLAGS (${mail.flags}) INTERNALDATE "${mail.date}" X-GM-MSGID ${mail.id} X-GM-LABELS (${mail.labels || ''}) BODY[]<0> {${raw.length}}\r\n`);
            socket.write(raw);
            socket.write(')\r\n');
        };
        say('* OK Gimap ready for requests');
        socket.on('error', () => {});
        socket.on('data', (data) => {
            held += data.toString('latin1');
            for (let at = held.indexOf('\r\n'); at >= 0; at = held.indexOf('\r\n')) {
                const line = held.slice(0, at);
                held = held.slice(at + 2);
                const [tag, verb, ...rest] = line.split(' ');
                commands.push(verb === 'LOGIN' ? 'LOGIN' : `${verb} ${rest.join(' ')}`.trim());
                if (verb === 'LOGIN') {
                    if (rest.join(' ') === `"${user}" "${password}"`) {
                        say(`${tag} OK ${user} authenticated (Success)`);
                    } else {
                        say(`${tag} NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)`);
                    }
                } else if (verb === 'EXAMINE') {
                    say(`* ${mails.length} EXISTS`);
                    say('* 0 RECENT');
                    say(`${tag} OK [READ-ONLY] INBOX selected. (Success)`);
                } else if (verb === 'FETCH') {
                    const [from, to] = rest[0].split(':').map(Number);
                    const cap = Number(/<0\.(\d+)>/.exec(line)?.[1] || 1e9);
                    for (let n = from; n <= to; n++) {
                        send(n, mails[n - 1], cap);
                    }
                    say(`${tag} OK Success`);
                } else if (verb === 'UID' && rest[0] === 'FETCH') {
                    for (const uid of rest[1].split(',').map(Number)) {
                        const n = mails.findIndex((m) => m.uid === uid);
                        if (n >= 0) {
                            send(n + 1, mails[n], Number(/<0\.(\d+)>/.exec(line)?.[1] || 1e9));
                        }
                    }
                    say(`${tag} OK Success`);
                } else if (verb === 'UID' && rest[0] === 'SEARCH') {
                    const words = (/\{([^}]*)\}/.exec(line)?.[1] || '').toLowerCase().split(' ').filter(Boolean);
                    // Whole words, as Gmail looks for them: "exam" is not in "example.com".
                    const uids = mails.filter((m) => words.some((w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^$()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`, 'i').test(m.raw))).map((m) => m.uid);
                    say(`* SEARCH ${uids.join(' ')}`);
                    say(`${tag} OK SEARCH completed (Success)`);
                } else if (verb === 'LOGOUT') {
                    say('* BYE LOGOUT Requested');
                    say(`${tag} OK 73 good day (Success)`);
                    socket.end();
                } else {
                    say(`${tag} BAD Unknown command`);
                }
            }
        });
    });
    // A test that fails part way must not keep the whole run waiting on this server.
    server.unref();
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
        port: server.address().port,
        commands,
        connect: () => net.connect(server.address().port, '127.0.0.1'),
        close: () => new Promise((done) => server.close(done)),
    })));
}

module.exports = { fakeImap, MAILS };
