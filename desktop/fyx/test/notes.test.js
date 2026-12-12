'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createNotes, deriveForYou, deriveAboutYou, KINDS, SOURCES } = require('../lib/notes');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** A disk in memory and a clock the test moves by hand. Whatever is written is copied, like a real file would be. */
function memory(initial, startAt = 1_000_000) {
    const disk = { value: initial, writes: 0 };
    const clock = { at: startAt };
    return {
        disk,
        clock,
        io: {
            read: () => disk.value,
            write: (f, v) => { disk.value = JSON.parse(JSON.stringify(v)); disk.writes += 1; },
            now: () => clock.at,
        },
    };
}

function fresh(initial) {
    const m = memory(initial);
    return { ...m, notes: createNotes('notes.json', m.io) };
}

test('KINDS and SOURCES are exactly the documented ones', () => {
    assert.deepEqual(KINDS, ['for-you', 'about-you']);
    assert.deepEqual(SOURCES, ['you', 'mail', 'agent', 'habit', 'fyx']);
});

test('a note is added with its fields, and the list shows the newest first', () => {
    const { notes, clock } = fresh();
    const a = notes.add({ kind: 'for-you', text: 'First', source: 'mail', key: 'mail:1' });
    clock.at += 10;
    const b = notes.add({ kind: 'for-you', text: 'Second' });
    clock.at += 10;
    const c = notes.add({ kind: 'about-you', text: 'Third', source: 'habit', key: 'pref:focus' });
    assert.deepEqual(a, { id: a.id, kind: 'for-you', text: 'First', source: 'mail', key: 'mail:1', at: 1_000_000 });
    assert.equal(b.source, 'fyx', 'Fyx is the default writer');
    assert.equal(b.key, '', 'a note without a key says so with an empty one');
    assert.deepEqual(notes.list().map((n) => n.text), ['Third', 'Second', 'First']);
    assert.deepEqual(notes.list('for-you').map((n) => n.id), [b.id, a.id]);
    assert.deepEqual(notes.list('about-you').map((n) => n.id), [c.id]);
    assert.deepEqual(notes.list('nonsense'), []);
});

test('two notes added in the same millisecond get different ids and keep their order', () => {
    const { notes } = fresh();
    const ids = new Set();
    for (let i = 0; i < 20; i += 1) {
        ids.add(notes.add({ kind: 'for-you', text: `n${i}` }).id);
    }
    assert.equal(ids.size, 20);
    assert.equal(notes.list()[0].text, 'n19', 'the last one added is on top even with the same time');
    assert.ok([...ids].every((id) => /^n[0-9a-z]+-[0-9a-z]+$/.test(id)));
});

test('what comes back is a copy: changing it never changes the store', () => {
    const { notes } = fresh();
    const added = notes.add({ kind: 'for-you', text: 'Keep me', key: 'k:1' });
    added.text = 'changed';
    notes.list()[0].text = 'changed again';
    assert.equal(notes.list()[0].text, 'Keep me');
    const listed = notes.list();
    listed.length = 0;
    assert.equal(notes.list().length, 1);
});

test('text is trimmed, its spaces collapsed, and an empty one is refused', () => {
    const { notes } = fresh();
    assert.equal(notes.add({ kind: 'for-you', text: '  Call \n  the   bank\t today  ' }).text, 'Call the bank today');
    assert.equal(notes.add({ kind: 'for-you', text: 'bell\u0007 rung' }).text, 'bell rung');
    for (const bad of ['', '   ', '\n\t', null, undefined, 42, {}, ['x']]) {
        assert.equal(notes.add({ kind: 'for-you', text: bad }), null, `refused: ${JSON.stringify(bad)}`);
    }
    assert.equal(notes.add(), null);
    assert.equal(notes.add(null), null);
    assert.equal(notes.list().length, 2);
});

test('long text is cut at a whole word, with no dots added', () => {
    const { notes } = fresh();
    const words = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
    const added = notes.add({ kind: 'for-you', text: words });
    assert.ok(added.text.length <= 200 && added.text.length > 150, `length ${added.text.length}`);
    assert.ok(words.startsWith(added.text), 'it is the start of the text, nothing added');
    assert.ok(words[added.text.length] === ' ', 'the cut falls between two words');
    assert.ok(!added.text.includes('…') && !added.text.includes('...'));

    // Exactly 200 characters stay whole; the cut also works when the 201st character is already a space.
    const exact = `${'a'.repeat(99)} ${'b'.repeat(100)}`;
    assert.equal(exact.length, 200);
    assert.equal(notes.add({ kind: 'for-you', text: exact }).text, exact);
    const spaced = `${'a'.repeat(99)} ${'b'.repeat(100)} tail`;
    assert.equal(notes.add({ kind: 'for-you', text: spaced }).text, exact);

    // One word longer than the limit has no place to be cut except inside it.
    assert.equal(notes.add({ kind: 'for-you', text: 'x'.repeat(300) }).text, 'x'.repeat(200));
});

test('a wrong kind or source is refused; a missing source means Fyx', () => {
    const { notes, disk } = fresh();
    assert.equal(notes.add({ kind: 'private', text: 'x' }), null);
    assert.equal(notes.add({ text: 'x' }), null);
    assert.equal(notes.add({ kind: 'for-you', text: 'x', source: 'robot' }), null);
    assert.equal(notes.add({ kind: 'for-you', text: 'x', source: null }), null);
    assert.equal(disk.writes, 0, 'a refused note writes nothing');
    for (const source of SOURCES) {
        assert.equal(notes.add({ kind: 'about-you', text: `from ${source}`, source }).source, source);
    }
    assert.equal(notes.add({ kind: 'for-you', text: 'plain', source: undefined }).source, 'fyx');
});

test('a key that is given but wrong refuses the whole note', () => {
    const { notes } = fresh();
    for (const bad of ['has space', '<b>', 'mail/1', 'a'.repeat(121), '', 7, {}, true]) {
        assert.equal(notes.add({ kind: 'for-you', text: 'x', key: bad }), null, `refused: ${JSON.stringify(bad)}`);
    }
    assert.equal(notes.list().length, 0, 'nothing was added without its key either');
    assert.equal(notes.add({ kind: 'for-you', text: 'ok', key: 'a'.repeat(120) }).key.length, 120);
    assert.equal(notes.add({ kind: 'for-you', text: 'ok', key: 'mail:Ab_9.x-y' }).key, 'mail:Ab_9.x-y');
    assert.equal(notes.add({ kind: 'for-you', text: 'no key', key: null }).key, '');
});

test('the same key is never written twice, even with other words', () => {
    const { notes } = fresh();
    assert.ok(notes.add({ kind: 'for-you', text: 'Deadline Friday', key: 'mail:9', source: 'mail' }));
    assert.equal(notes.add({ kind: 'for-you', text: 'Deadline Friday, new words', key: 'mail:9', source: 'mail' }), null);
    assert.equal(notes.add({ kind: 'about-you', text: 'other kind', key: 'mail:9' }), null);
    assert.equal(notes.list().length, 1);
    // Notes without a key are the person's own and may repeat.
    assert.ok(notes.add({ kind: 'for-you', text: 'Same words', source: 'you' }));
    assert.ok(notes.add({ kind: 'for-you', text: 'Same words', source: 'you' }));
});

test('a removed note stays removed: its key is not written again, even after a restart', () => {
    const m = memory();
    const notes = createNotes('notes.json', m.io);
    const note = notes.add({ kind: 'for-you', text: 'Pay rent', key: 'mail:rent', source: 'mail' });
    assert.equal(notes.remove(note.id), true);
    assert.equal(notes.remove(note.id), false, 'it is gone, so a second remove has nothing to do');
    assert.equal(notes.remove('nope'), false);
    assert.equal(notes.list().length, 0);
    assert.equal(notes.add({ kind: 'for-you', text: 'Pay rent', key: 'mail:rent', source: 'mail' }), null);
    assert.deepEqual(m.disk.value.gone, ['mail:rent']);
    const again = createNotes('notes.json', m.io);
    assert.equal(again.add({ kind: 'for-you', text: 'Pay rent', key: 'mail:rent', source: 'mail' }), null);
    assert.equal(again.sync('for-you', [{ text: 'Pay rent', source: 'mail', key: 'mail:rent' }]), 0);
    // A note that had no key leaves nothing behind.
    const plain = notes.add({ kind: 'for-you', text: 'Plain', source: 'you' });
    notes.remove(plain.id);
    assert.deepEqual(m.disk.value.gone, ['mail:rent']);
    assert.ok(notes.add({ kind: 'for-you', text: 'Plain', source: 'you' }));
});

test('only the newest 500 tombstones are kept', () => {
    const m = memory();
    const notes = createNotes('notes.json', m.io);
    for (let i = 0; i < 510; i += 1) {
        const note = notes.add({ kind: 'for-you', text: `n${i}`, key: `k:${i}` });
        notes.remove(note.id);
    }
    assert.equal(m.disk.value.gone.length, 500);
    assert.equal(m.disk.value.gone[0], 'k:10');
    assert.equal(m.disk.value.gone[499], 'k:509');
    assert.ok(notes.add({ kind: 'for-you', text: 'old one back', key: 'k:0' }), 'a tombstone that fell off no longer blocks');
    assert.equal(notes.add({ kind: 'for-you', text: 'new one', key: 'k:509' }), null);
});

test('each kind holds 60 notes, and the ones Fyx wrote go before the person\'s own', () => {
    const { notes, clock } = fresh();
    const mine = [];
    for (let i = 0; i < 10; i += 1) {
        mine.push(notes.add({ kind: 'for-you', text: `mine ${i}`, source: 'you' }).id);
        clock.at += 1;
    }
    for (let i = 0; i < 55; i += 1) {
        notes.add({ kind: 'for-you', text: `fyx ${i}`, source: 'fyx', key: `f:${i}` });
        clock.at += 1;
    }
    const list = notes.list('for-you');
    assert.equal(list.length, 60);
    assert.ok(mine.every((id) => list.some((n) => n.id === id)), 'all ten of the person\'s own are still there');
    assert.equal(list.filter((n) => n.source === 'fyx').length, 50);
    assert.ok(!list.some((n) => n.text === 'fyx 0') && list.some((n) => n.text === 'fyx 5'), 'the oldest five of Fyx went');
    // The other kind has its own room.
    assert.ok(notes.add({ kind: 'about-you', text: 'separate', source: 'habit' }));
    assert.equal(notes.list('about-you').length, 1);
});

test('when a kind is all the person\'s own, the oldest of them goes, but Fyx cannot push them out', () => {
    const { notes, clock, disk } = fresh();
    for (let i = 0; i < 61; i += 1) {
        notes.add({ kind: 'for-you', text: `mine ${i}`, source: 'you' });
        clock.at += 1;
    }
    let list = notes.list('for-you');
    assert.equal(list.length, 60);
    assert.ok(!list.some((n) => n.text === 'mine 0') && list.some((n) => n.text === 'mine 1'));
    const writes = disk.writes;
    assert.equal(notes.add({ kind: 'for-you', text: 'from Fyx', source: 'fyx', key: 'f:1' }), null, 'it would be the first to go, so it is refused');
    assert.equal(disk.writes, writes);
    list = notes.list('for-you');
    assert.equal(list.length, 60);
    assert.ok(list.every((n) => n.source === 'you'));
});

test('edit changes the words, marks the note edited and keeps everything else', () => {
    const { notes, clock } = fresh();
    const note = notes.add({ kind: 'for-you', text: 'Call Asha', source: 'mail', key: 'mail:5' });
    clock.at += 5000;
    const edited = notes.edit(note.id, '  Call   Asha at five  ');
    assert.deepEqual(edited, { ...note, text: 'Call Asha at five', edited: true });
    assert.equal(notes.list()[0].edited, true);
    assert.equal(notes.list()[0].at, note.at, 'the time it was written does not move');
    // The key still counts: the same mail is not written down again.
    assert.equal(notes.add({ kind: 'for-you', text: 'Call Asha', source: 'mail', key: 'mail:5' }), null);
});

test('edit refuses what add would refuse, and unknown notes', () => {
    const { notes, disk } = fresh();
    const note = notes.add({ kind: 'for-you', text: 'Keep' });
    const writes = disk.writes;
    for (const bad of ['', '   ', null, undefined, 5]) {
        assert.equal(notes.edit(note.id, bad), null);
    }
    assert.equal(notes.edit('missing', 'words'), null);
    assert.equal(notes.list()[0].text, 'Keep');
    assert.equal(disk.writes, writes);
    // Long words are cut the same way, and the same words again are not an edit.
    const long = Array.from({ length: 80 }, () => 'bit').join(' ');
    const cut = notes.edit(note.id, long);
    assert.ok(cut.text.length <= 200 && long.startsWith(cut.text) && long[cut.text.length] === ' ');
    const same = notes.edit(note.id, cut.text);
    assert.equal(same.text, cut.text);
    assert.equal(disk.writes, writes + 1, 'only the real change was written');
    const plain = notes.add({ kind: 'for-you', text: 'Same' });
    assert.equal(notes.edit(plain.id, 'Same').edited, undefined);
});

test('sync adds only what is new and says how many', () => {
    const { notes, disk } = fresh();
    const first = [
        { kind: 'for-you', text: 'Newest', source: 'mail', key: 'mail:3' },
        { kind: 'for-you', text: 'Middle', source: 'fyx', key: 'job:2' },
        { kind: 'for-you', text: 'Oldest', source: 'agent', key: 'agent:1' },
    ];
    assert.equal(notes.sync('for-you', first), 3);
    assert.equal(disk.writes, 1, 'one write for the whole batch');
    assert.deepEqual(notes.list().map((n) => n.text), ['Newest', 'Middle', 'Oldest'], 'the list keeps the order the candidates came in');
    assert.equal(notes.sync('for-you', first), 0);
    assert.equal(disk.writes, 1, 'nothing new, nothing written');
    const next = [{ text: 'Fresh', key: 'mail:4', source: 'mail' }, ...first];
    assert.equal(notes.sync('for-you', next), 1);
    assert.equal(notes.list()[0].text, 'Fresh');
    // What the person removed is not brought back by the next sync.
    notes.remove(notes.list().find((n) => n.key === 'job:2').id);
    assert.equal(notes.sync('for-you', next), 0);
});

test('sync only takes candidates of its own kind, and skips what is not a note', () => {
    const { notes } = fresh();
    const mixed = [
        { kind: 'about-you', text: 'wrong kind', source: 'habit', key: 'pref:x' },
        null,
        'text',
        { text: '', source: 'fyx', key: 'e:1' },
        { text: 'bad source', source: 'robot', key: 'e:2' },
        { text: 'bad key', source: 'fyx', key: 'has space' },
        { text: 'good', source: 'fyx', key: 'e:3' },
    ];
    assert.equal(notes.sync('for-you', mixed), 1);
    assert.deepEqual(notes.list().map((n) => n.text), ['good']);
    assert.equal(notes.sync('nonsense', mixed), 0);
    assert.equal(notes.sync('for-you', 'not a list'), 0);
    assert.equal(notes.sync('for-you'), 0);
});

test('whatever is on disk is cleaned: garbage means no notes, bad notes are dropped, good ones kept', () => {
    for (const junk of [undefined, null, 'garbage', 42, true, [], {}, { notes: 'x' }, { notes: { a: 1 } }, { notes: [null, 5, 'a', []] }, { gone: 7 }]) {
        const notes = createNotes('n.json', { read: () => junk, write: () => {} });
        assert.deepEqual(notes.list(), [], `empty for ${JSON.stringify(junk)}`);
        assert.ok(notes.add({ kind: 'for-you', text: 'works after' }));
    }
    const disk = {
        v: 1,
        notes: [
            { id: 'a1', kind: 'for-you', text: '  good   one ', source: 'mail', key: 'mail:1', at: 50, edited: true },
            { id: 'a2', kind: 'secret', text: 'bad kind', source: 'fyx', at: 1 },
            { id: 'a3', kind: 'for-you', text: 'bad source', source: 'robot', at: 1 },
            { id: 'a4', kind: 'for-you', text: '   ', source: 'fyx', at: 1 },
            { id: 'a5', kind: 'for-you', text: 7, source: 'fyx', at: 1 },
            { kind: 'for-you', text: 'no id', source: 'fyx', at: 1 },
            { id: 'bad id!', kind: 'for-you', text: 'odd id', source: 'fyx', at: 1 },
            { id: 'a1', kind: 'for-you', text: 'same id again', source: 'fyx', at: 1 },
            { id: 'a6', kind: 'for-you', text: 'same key again', source: 'fyx', key: 'mail:1', at: 1 },
            { id: 'a7', kind: 'about-you', text: 'bad key and time', source: 'habit', key: 'no good', at: 'soon' },
            { id: 'a8', kind: 'for-you', text: 'x'.repeat(300), source: 'you', at: 20, edited: 'yes' },
        ],
        gone: ['k:1', 'k:1', 'bad key', 3, null, 'k:2'],
    };
    const notes = createNotes('n.json', { read: () => disk, write: () => {} });
    const list = notes.list();
    assert.deepEqual(list.map((n) => n.id), ['a1', 'a8', 'a7']);
    assert.deepEqual(list[0], { id: 'a1', kind: 'for-you', text: 'good one', source: 'mail', key: 'mail:1', at: 50, edited: true });
    assert.deepEqual(list[1], { id: 'a8', kind: 'for-you', text: 'x'.repeat(200), source: 'you', key: '', at: 20 });
    assert.deepEqual(list[2], { id: 'a7', kind: 'about-you', text: 'bad key and time', source: 'habit', key: '', at: 0 });
    assert.equal(notes.add({ kind: 'for-you', text: 'again', key: 'k:2' }), null, 'good tombstones are kept');
    assert.ok(notes.add({ kind: 'for-you', text: 'fine', key: 'bad:key' }));
});

test('a disk with too many notes is trimmed to the caps when it is read', () => {
    const many = Array.from({ length: 75 }, (_, i) => ({ id: `x${i}`, kind: 'for-you', text: `t${i}`, source: i < 3 ? 'you' : 'fyx', at: i + 1 }));
    const gone = Array.from({ length: 520 }, (_, i) => `g:${i}`);
    const notes = createNotes('n.json', { read: () => ({ v: 1, notes: many, gone }), write: () => {} });
    const list = notes.list();
    assert.equal(list.length, 60);
    assert.ok(['x0', 'x1', 'x2'].every((id) => list.some((n) => n.id === id)), 'the person\'s own survive the trim');
    assert.equal(notes.add({ kind: 'for-you', text: 'last 500 kept', key: 'g:519' }), null);
    assert.ok(notes.add({ kind: 'about-you', text: 'first 20 fell off', key: 'g:0' }));
});

test('every change is written in the documented format, and a new store reads it back', () => {
    const m = memory();
    const notes = createNotes('notes.json', m.io);
    assert.equal(m.disk.writes, 0, 'reading alone writes nothing');
    notes.list();
    assert.equal(m.disk.writes, 0);
    const a = notes.add({ kind: 'for-you', text: 'Pay rent', source: 'mail', key: 'mail:rent' });
    assert.equal(m.disk.writes, 1);
    assert.deepEqual(m.disk.value, { v: 1, notes: [{ id: a.id, kind: 'for-you', text: 'Pay rent', source: 'mail', key: 'mail:rent', at: 1_000_000 }], gone: [] });
    const b = notes.add({ kind: 'about-you', text: 'You use the focus timer regularly.', source: 'habit', key: 'pref:focus' });
    assert.equal(m.disk.writes, 2);
    notes.edit(b.id, 'I use the focus timer');
    assert.equal(m.disk.writes, 3);
    assert.equal(m.disk.value.notes[1].edited, true);
    notes.remove(a.id);
    assert.equal(m.disk.writes, 4);
    assert.deepEqual(m.disk.value.gone, ['mail:rent']);
    assert.deepEqual(m.disk.value.notes.map((n) => n.id), [b.id]);

    const reopened = createNotes('notes.json', m.io);
    assert.deepEqual(reopened.list(), [{ id: b.id, kind: 'about-you', text: 'I use the focus timer', source: 'habit', key: 'pref:focus', at: 1_000_000, edited: true }]);
    assert.equal(reopened.add({ kind: 'for-you', text: 'Pay rent', key: 'mail:rent' }), null);

    reopened.reset();
    assert.equal(m.disk.writes, 5);
    assert.deepEqual(m.disk.value, { v: 1, notes: [], gone: [] });
    assert.deepEqual(reopened.list(), []);
    assert.ok(reopened.add({ kind: 'for-you', text: 'Pay rent', key: 'mail:rent' }), 'reset also forgets what was removed');
});

test('the file functions cannot reach into the store, and their failures do not crash it', () => {
    let seen = null;
    const notes = createNotes('n.json', { read: () => { throw new Error('file is broken'); }, write: (f, v) => { seen = v; v.notes.length = 0; v.gone.push('hacked'); throw new Error('disk full'); } });
    assert.deepEqual(notes.list(), [], 'a file that cannot be read is no notes');
    const note = notes.add({ kind: 'for-you', text: 'Still here', key: 'k:1' });
    assert.ok(note, 'a failed write does not make the add fail');
    assert.equal(seen.notes.length, 0);
    assert.equal(notes.list().length, 1, 'what was handed to write was a copy');
    assert.equal(notes.add({ kind: 'for-you', text: 'x', key: 'hacked' }) !== null, true);
});

// ---- deriveForYou ----

const NOW = new Date(2026, 11, 10, 14).getTime();

test('a mail with a time of its own becomes a note, with the moment in plain words', () => {
    const at = new Date(2026, 11, 10, 17).getTime();
    const [note, ...rest] = deriveForYou({ now: NOW, mails: [{ uid: 'u42', subject: 'Dentist visit', from: 'Dr Rao', label: 'Appointment', at, timed: true, point: 'Bring forms' }] });
    assert.equal(rest.length, 0);
    assert.equal(note.kind, 'for-you');
    assert.equal(note.source, 'mail');
    assert.equal(note.key, 'mail:u42');
    assert.equal(note.at, at);
    assert.match(note.text, /^Dentist visit — \S+ 10 \S+, \d{1,2}[:.]00\D*\(Dr Rao\)$/);
    const noSender = deriveForYou({ now: NOW, mails: [{ uid: 1, subject: 'Standup', at, timed: true }] })[0];
    assert.match(noSender.text, /^Standup — \S+ 10 \S+, \d{1,2}[:.]00\D*$/);
    assert.ok(!noSender.text.includes('('));
});

// A note is kept, so "tomorrow" written today would be untrue tomorrow (6 Dec 2026): the moment is always a real date.
test('the moment is told as a real date, so a kept note stays true the next day', () => {
    const when = (at) => deriveForYou({ now: NOW, mails: [{ uid: 'a', subject: 'Call', at, timed: true }] })[0].text;
    const day = (d) => `${d.toLocaleDateString([], { weekday: 'short' })} ${d.getDate()} ${d.toLocaleDateString([], { month: 'short' })}`;

    const tomorrow = new Date(2026, 11, 11, 10, 30);
    assert.match(when(tomorrow.getTime()), new RegExp(`^Call \\u2014 ${day(tomorrow)}, 10[:.]30`));
    assert.ok(!/today|tomorrow|yesterday/i.test(when(tomorrow.getTime())));
    const in5 = new Date(2026, 11, 15, 9);
    assert.match(when(in5.getTime()), new RegExp(`^Call \\u2014 ${day(in5)}, 9[:.]00`));
    const in14 = new Date(2026, 11, 24, 9);
    assert.match(when(in14.getTime()), new RegExp(`^Call \\u2014 ${day(in14)}, 9[:.]00`));
    // Just before midnight, seen just after it: still its own date.
    const late = new Date(2026, 11, 10, 23, 40);
    assert.match(deriveForYou({ now: late.getTime() + 30 * 60 * 1000, mails: [{ uid: 'b', subject: 'Late', at: late.getTime(), timed: true }] })[0].text, new RegExp(`^Late \\u2014 ${day(late)}, 11[:.]40`));
});

test('mails that are past, untimed or without an id are skipped', () => {
    const at = new Date(2026, 11, 10, 17).getTime();
    const mails = [
        { uid: 'old', subject: 'Two hours ago', at: NOW - 2 * HOUR, timed: true },
        { uid: 'edge', subject: 'Exactly an hour ago', at: NOW - HOUR, timed: true },
        { uid: 'recent', subject: 'Half an hour ago', at: NOW - HOUR / 2, timed: true },
        { uid: 'plain', subject: 'No time of its own', at, timed: false },
        { uid: 'maybe', subject: 'Timed is not true', at, timed: 'yes' },
        { subject: 'No uid', at, timed: true },
        { uid: '', subject: 'Empty uid', at, timed: true },
        { uid: 'has space', subject: 'Bad key', at, timed: true },
        { uid: 'nosubject', at, timed: true },
        { uid: 'noat', subject: 'No time', timed: true },
        null,
        'text',
    ];
    assert.deepEqual(deriveForYou({ now: NOW, mails }).map((n) => n.key), ['mail:recent']);
});

test('long subjects and senders are cut at a word', () => {
    const at = new Date(2026, 11, 10, 17).getTime();
    const subject = Array.from({ length: 30 }, (_, i) => `topic${i}`).join(' ');
    const [note] = deriveForYou({ now: NOW, mails: [{ uid: 'x', subject, from: `${'Name '.repeat(30)}`, at, timed: true }] });
    const title = note.text.split(' — ')[0];
    assert.ok(title.length <= 80 && subject.startsWith(title) && subject[title.length] === ' ');
    assert.ok(!note.text.includes('...') && !note.text.includes('…'));
    assert.ok(note.text.length <= 200);
});

test('jobs Fyx did become notes in their own words', () => {
    const jobs = [
        { id: 'j1', kind: 'reply', title: 'Lunch on Friday?', at: NOW - 3000 },
        { id: 'j2', kind: 'prep', title: 'the 3 PM review', at: NOW - 2000 },
        { id: 'j3', kind: 'todo', title: 'Buy a charger', at: NOW - 1000 },
        { id: 'j4', kind: 'todo', title: 'No time given' },
        { id: 'j5', kind: 'dance', title: 'Unknown kind', at: NOW },
        { id: 'j6', kind: 'todo', title: '   ', at: NOW },
        { kind: 'todo', title: 'No id', at: NOW },
        { id: 'j8', kind: 'todo', at: NOW },
        null,
    ];
    const out = deriveForYou({ now: NOW, jobs });
    assert.deepEqual(out.map((n) => n.text), [
        'Added "No time given" to your list',
        'Added "Buy a charger" to your list',
        'Got ready for the 3 PM review: the details are at hand',
        'Drafted a reply to "Lunch on Friday?" for you to check',
    ]);
    assert.deepEqual(out.map((n) => n.key), ['job:j4', 'job:j3', 'job:j2', 'job:j1']);
    assert.ok(out.every((n) => n.source === 'fyx' && n.kind === 'for-you'));
    assert.equal(out[0].at, NOW, 'a job without a time is from now');
    assert.equal(out[1].at, NOW - 1000);
});

test('a finished coding task becomes a note, with the files when there are some', () => {
    const agentRecent = [
        { task: 'Add a dark mode', state: 'done', at: NOW - 5000, files: 3 },
        { task: 'Fix the login bug', state: 'answered', at: NOW - 6000, files: 1 },
        { task: 'Explain the build', state: 'done', at: NOW - 7000 },
        { task: 'Still running', state: 'working', at: NOW - 8000, files: 2 },
        { task: 'Stopped by you', state: 'stopped', at: NOW - 9000 },
        { task: 'Failed once', state: 'failed', at: NOW - 9500 },
        { task: 'No time', state: 'done' },
        { state: 'done', at: NOW - 1 },
    ];
    const out = deriveForYou({ now: NOW, agentRecent });
    assert.deepEqual(out.map((n) => n.text), [
        'Your coding agent finished "Add a dark mode" (3 files changed)',
        'Your coding agent finished "Fix the login bug" (1 file changed)',
        'Your coding agent finished "Explain the build"',
    ]);
    assert.deepEqual(out.map((n) => n.key), [`agent:${NOW - 5000}`, `agent:${NOW - 6000}`, `agent:${NOW - 7000}`]);
    assert.ok(out.every((n) => n.source === 'agent'));
});

test('notes from every source are newest first, with at most twelve and no repeats', () => {
    const jobs = Array.from({ length: 10 }, (_, i) => ({ id: `j${i}`, kind: 'todo', title: `job ${i}`, at: NOW - 100 * (i + 1) }));
    const agentRecent = Array.from({ length: 10 }, (_, i) => ({ task: `task ${i}`, state: 'done', at: NOW - 1000 * (i + 1) }));
    const mails = [{ uid: 'm1', subject: 'Soon', at: NOW + HOUR, timed: true }, { uid: 'm1', subject: 'Soon again', at: NOW + HOUR, timed: true }];
    const out = deriveForYou({ now: NOW, mails, jobs, agentRecent });
    assert.equal(out.length, 12);
    assert.equal(out[0].key, 'mail:m1');
    assert.equal(out.filter((n) => n.key === 'mail:m1').length, 1, 'one mail listed twice is one note');
    for (let i = 1; i < out.length; i += 1) {
        assert.ok(out[i - 1].at >= out[i].at, 'newest first');
    }
    assert.deepEqual(out.slice(1, 11).map((n) => n.key), jobs.map((n) => `job:${n.id}`));
    assert.deepEqual(deriveForYou({ now: NOW }), []);
    assert.deepEqual(deriveForYou({ now: NOW, mails: null, jobs: 'x', agentRecent: {} }), []);
    assert.deepEqual(deriveForYou(), []);
});

test('derived notes go straight into sync, and a second look adds nothing', () => {
    const { notes } = fresh();
    const at = new Date(2026, 11, 10, 17).getTime();
    const input = {
        now: NOW,
        mails: [{ uid: 'u1', subject: 'Review', at, timed: true }],
        jobs: [{ id: 'j1', kind: 'reply', title: 'Hi', at: NOW - 10 }],
        agentRecent: [{ task: 'Build it', state: 'done', at: NOW - 20, files: 2 }],
    };
    assert.equal(notes.sync('for-you', deriveForYou(input)), 3);
    assert.equal(notes.sync('for-you', deriveForYou(input)), 0);
    assert.equal(notes.list('for-you')[0].source, 'mail');
});

// ---- deriveAboutYou ----

const ABOUT_NOW = new Date(2026, 11, 10, 14).getTime();
const hoursRow = (byHour) => Array.from({ length: 24 }, (_, h) => byHour[h] || 0);
const usageOf = ({ days = 10, counts = {}, hours = {} } = {}) => ({ v: 1, since: ABOUT_NOW - days * DAY, counts, hours });

test('about-you says nothing until there is real evidence', () => {
    const rich = { counts: { agent: 20, today: 10 }, hours: { agent: hoursRow({ 9: 20 }) } };
    assert.ok(deriveAboutYou({ usage: usageOf(rich), now: ABOUT_NOW }).length > 0, 'the same counts do say something with enough days');
    assert.deepEqual(deriveAboutYou({ usage: usageOf({ ...rich, days: 5 }), now: ABOUT_NOW }), [], 'five whole days is not a week yet');
    assert.deepEqual(deriveAboutYou({ usage: usageOf({ counts: { agent: 11 }, hours: {} }), now: ABOUT_NOW }), [], 'eleven presses is not enough');
    assert.deepEqual(deriveAboutYou({ usage: { ...usageOf(rich), since: ABOUT_NOW + DAY }, now: ABOUT_NOW }), [], 'a start in the future counts for nothing');
    assert.deepEqual(deriveAboutYou({ usage: { ...usageOf(rich), since: 0 }, now: ABOUT_NOW }), []);
    for (const junk of [undefined, null, 'x', 5, [], {}, { since: 'a', counts: 'b' }]) {
        assert.deepEqual(deriveAboutYou({ usage: junk, now: ABOUT_NOW }), [], `nothing for ${JSON.stringify(junk)}`);
    }
    assert.deepEqual(deriveAboutYou(), []);
});

test('about-you names the tile used most, and when each one is used', () => {
    const usage = usageOf({
        counts: { agent: 20, today: 8, mail: 4 },
        hours: {
            agent: hoursRow({ 9: 18, 14: 2 }),
            today: hoursRow({ 20: 5, 2: 3 }),
            mail: hoursRow({ 15: 4 }),
        },
    });
    const out = deriveAboutYou({ usage, now: ABOUT_NOW });
    assert.deepEqual(out.map((n) => n.text), [
        'You check your coding agent most often.',
        'You usually look at your coding agent in the morning.',
        "You usually look at today's list in the evening.",
    ]);
    assert.deepEqual(out.map((n) => n.key), ['pref:top:agent', 'pref:when:agent:morning', 'pref:when:today:evening']);
    assert.ok(out.every((n) => n.kind === 'about-you' && n.source === 'habit' && n.at === ABOUT_NOW));
    assert.ok(out.every((n) => /^[A-Z]/.test(n.text)), 'sentences start with a capital letter');
});

test('about-you thresholds: 35% for the top tile, 6 presses and 60% for the time of day, 5 for focus', () => {
    const others = (n) => ({ today: n, focus: n, brief: n, mail: n, week: n });
    // 7 of 20 is exactly 35%; 4 of 19 is not.
    const exact = deriveAboutYou({ usage: usageOf({ counts: { agent: 7, today: 3, focus: 3, brief: 3, mail: 2, week: 2 } }), now: ABOUT_NOW });
    assert.deepEqual(exact.map((n) => n.key), ['pref:top:agent']);
    const below = deriveAboutYou({ usage: usageOf({ counts: { agent: 4, ...others(3) } }), now: ABOUT_NOW });
    assert.deepEqual(below, []);

    const whenKeys = (week, extra) => deriveAboutYou({
        usage: usageOf({ counts: { week: week.reduce((a, b) => a + b, 0), mail: 3, today: 3 }, hours: { week: hoursRow({ 8: week[0], 15: week[1], 22: week[2] }) } }),
        now: ABOUT_NOW,
        ...extra,
    }).map((n) => n.key).filter((k) => k.startsWith('pref:when:'));
    assert.deepEqual(whenKeys([6, 4, 0]), ['pref:when:week:morning'], 'exactly 60% is enough');
    assert.deepEqual(whenKeys([5, 5, 0]), [], 'half and half is no habit');
    assert.deepEqual(whenKeys([4, 3, 3]), [], 'spread over the day is no habit');
    assert.deepEqual(whenKeys([1, 7, 1]), ['pref:when:week:afternoon']);
    assert.deepEqual(whenKeys([0, 0, 6]), ['pref:when:week:evening']);
    // Five presses of one tile are too few to name a time of day.
    const few = deriveAboutYou({ usage: usageOf({ counts: { week: 5, mail: 4, today: 4 }, hours: { week: hoursRow({ 8: 5 }) } }), now: ABOUT_NOW });
    assert.ok(!few.some((n) => n.key.startsWith('pref:when:')));
});

test('about-you hour boundaries: 5 to 11 morning, 12 to 17 afternoon, 18 to 4 evening', () => {
    const partOf = (hour) => {
        const usage = usageOf({ counts: { agent: 12 }, hours: { agent: hoursRow({ [hour]: 12 }) } });
        return deriveAboutYou({ usage, now: ABOUT_NOW }).map((n) => n.key).find((k) => k.startsWith('pref:when:')).split(':')[3];
    };
    assert.deepEqual([4, 5, 11, 12, 17, 18, 23, 0].map(partOf), ['evening', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'evening']);
});

test('about-you notices a regular focus timer, and keeps to five notes, strongest first', () => {
    const focus = deriveAboutYou({ usage: usageOf({ counts: { focus: 5, mail: 7 } }), now: ABOUT_NOW });
    assert.ok(focus.some((n) => n.key === 'pref:focus' && n.text === 'You use the focus timer regularly.'));
    const four = deriveAboutYou({ usage: usageOf({ counts: { focus: 4, mail: 8 } }), now: ABOUT_NOW });
    assert.ok(!four.some((n) => n.key === 'pref:focus'));

    const counts = { agent: 10, today: 10, focus: 10, brief: 10, mail: 10, week: 10 };
    const hours = Object.fromEntries(Object.keys(counts).map((t) => [t, hoursRow({ 9: 10 })]));
    const out = deriveAboutYou({ usage: usageOf({ counts, hours }), now: ABOUT_NOW });
    assert.equal(out.length, 5);
    assert.deepEqual(out.map((n) => n.key), ['agent', 'today', 'focus', 'brief', 'mail'].map((t) => `pref:when:${t}:morning`));
});

test('about-you notes go into the store, and a second look adds nothing', () => {
    const { notes } = fresh();
    const usage = usageOf({ counts: { agent: 20, focus: 6 }, hours: { agent: hoursRow({ 9: 20 }) } });
    const first = deriveAboutYou({ usage, now: ABOUT_NOW });
    assert.equal(notes.sync('about-you', first), first.length);
    assert.ok(first.length >= 3);
    assert.equal(notes.sync('about-you', deriveAboutYou({ usage, now: ABOUT_NOW + HOUR })), 0);
    // The person can take one away, and it does not come back.
    const gone = notes.list('about-you').find((n) => n.key === 'pref:top:agent');
    notes.remove(gone.id);
    assert.equal(notes.sync('about-you', deriveAboutYou({ usage, now: ABOUT_NOW + 2 * HOUR })), 0);
});
