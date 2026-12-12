'use strict';

/**
 * What Fyx says at the top of the widget: over 500 lines, picked for the moment, and none said again until the others have
 * had their turn. All of it is here on the computer: no model, no tokens. In a line, {, name} is ", Maya" or nothing,
 * { name} is " Maya" or nothing, and {done}, {open} and {mails} are today's numbers.
 */
const HELLO_KIT = {
    first: {
        morning: [
            'Good morning{, name}.', 'Morning{, name}!', 'Hey{ name}, good morning.', 'Rise and shine{, name}!', 'Top of the morning{, name}.',
            'Morning{, name}. Slept well?', 'Hi{ name}, a new day is here.', 'Good to see you this morning.', 'Coffee first{, name}?', 'Hey{ name}, ready for today?',
            'A fresh day{, name}.', 'Bright and early{, name}!', 'Morning{, name}. Let’s go!', 'You’re up early{, name}.', 'Good morning, superstar.',
            'Hello{ name}, happy morning.', 'Morning has arrived{, name}.', 'Hey{ name}, today looks good.', 'Fresh start{, name}?', 'Morning{, name}. Big plans?',
            'Up and running{, name}?', 'Hi{ name}, sleep well?', 'Good morning. I’m all set.', 'Morning{, name}. I missed you.', 'Hey{ name}, it’s a new one.',
            'Sun’s up{, name}.', 'Early bird{, name}!', 'A brand new day{, name}.', 'Good morning, friend.', 'Morning{, name}. Shall we?',
            'Hi{ name}, here’s to today.', 'Morning{, name}, looking sharp.', 'Hey{ name}, nice to see you.', 'Ready when you are{, name}.', 'Today’s all yours{, name}.',
            'Morning! Tea or coffee{, name}?', 'Good morning, champion.', 'Hey{ name}, let’s make it count.', 'New day, clean slate{, name}.', 'Hi{ name}, happy to see you.',
            'Morning{, name}. All good?', 'And we’re off{, name}!', 'Good day ahead{, name}.', 'Hello{ name}, let’s begin.', 'Morning{, name}. What a day.',
            'Hey there{, name}. Good morning.', 'Up already{, name}? Nice.', 'A good day for it{, name}.', 'First things first{, name}.', 'Morning{, name}. You’ve got this.',
        ],
        midday: [
            'Good afternoon{, name}.', 'Afternoon{, name}!', 'Hey{ name}, how’s it going?', 'Hi{ name}, how’s your day?', 'Good to see you{, name}.',
            'Hey{ name}, welcome back.', 'Afternoon{, name}. All good?', 'Back again{, name}!', 'Hi{ name}, lunch done?', 'How’s today treating you{, name}?',
            'Halfway there{, name}.', 'Hey{ name}, nice to see you.', 'Afternoon check-in{, name}.', 'Still going strong{, name}?', 'Hi{ name}, good timing.',
            'Good afternoon, friend.', 'Hello again{, name}.', 'There you are{, name}!', 'Hey{ name}, I’m right here.', 'Afternoon{, name}. Keeping well?',
            'Hi{ name}, how’s the energy?', 'Welcome back{, name}.', 'Nice to have you back{, name}.', 'Hey{ name}, good day so far?', 'Afternoon, superstar.',
            'Look who’s back{, name}!', 'Hi{ name}, taking a break?', 'Good afternoon. All set?', 'Hey{ name}, what’s new?', 'Going well{, name}?',
            'Hello{ name}, good to have you.', 'Afternoon{, name}. Need a hand?', 'Hi there{, name}.', 'Hey{ name}, you’re doing fine.', 'Mid-day hello{, name}.',
            'Bright afternoon{, name}?', 'Afternoon{, name}. Stretch a bit?', 'Hi{ name}, had some water?', 'Back so soon{, name}?', 'Good one so far{, name}?',
            'Hey{ name}, nice timing.', 'Keep it up{, name}.', 'Hello{ name}, how are things?', 'Good afternoon, champion.', 'Hi{ name}, I saved your spot.',
            'Hey{ name}, ready for more?', 'Afternoon{, name}. On a roll?', 'Oh hello{, name}!', 'Hi{ name}, I’m here for it.', 'Second half{, name}. Let’s go.',
        ],
        evening: [
            'Good evening{, name}.', 'Evening{, name}!', 'Hey{ name}, how was your day?', 'Hey{ name}, welcome back.', 'Evening{, name}. All good?',
            'Hi{ name}, good to see you.', 'You made it{, name}.', 'Hey{ name}, winding down?', 'Good evening, friend.', 'How did today go{, name}?',
            'Evening{, name}. Long day?', 'Hello again{, name}.', 'Hi{ name}, time to relax?', 'Nice to see you tonight{, name}.', 'Hey{ name}, still at it?',
            'Evening check-in{, name}.', 'Back again{, name}!', 'Evening{, name}. Dinner yet?', 'Hi{ name}, how are you feeling?', 'Good evening, superstar.',
            'Hey{ name}, nice to have you.', 'There you are{, name}!', 'What a day{, name}.', 'Evening{, name}. You did well.', 'Hi{ name}, I’m still here.',
            'Good to have you back{, name}.', 'Hey{ name}, one more thing?', 'Evening, champion.', 'Hello{ name}, good evening.', 'Hi{ name}, day nearly done.',
            'Evening{, name}. Take it easy.', 'Hey{ name}, proud of today?', 'Look who’s back{, name}!', 'Sun’s going down{, name}.', 'Hi there{, name}.',
            'Evening{, name}. Need anything?', 'Hey{ name}, how’s the night?', 'Good evening. All set?', 'Time to breathe{, name}.', 'Hello{ name}, nice timing.',
            'Hey{ name}, good one today?', 'Evening{, name}. Ready for more?', 'You’re back{, name}!', 'Evening shift{, name}?', 'Hi{ name}, I kept things tidy.',
            'Hey{ name}, let’s wrap up well.', 'Good evening. Feeling good?', 'Evening{, name}. Nice work today.', 'Hi{ name}, glad you’re here.', 'A calm evening{, name}?',
        ],
        late: [
            'Still up{, name}?', 'Hey{ name}, late one tonight.', 'Night owl mode{, name}?', 'Good to see you{, name}.', 'Burning the midnight oil{, name}?',
            'Up late{, name}.', 'Hi{ name}, can’t sleep?', 'Quiet hours{, name}.', 'Hey{ name}, it’s getting late.', 'Late night{, name}?',
            'The world’s asleep{, name}.', 'Hello, night owl.', 'Just us now{, name}.', 'Hey{ name}, I’m up too.', 'Still going{, name}? Respect.',
            'Hi{ name}, one more thing?', 'Late shift{, name}?', 'Moon’s out{, name}.', 'Past bedtime{, name}?', 'Hey{ name}, go easy tonight.',
            'Night owl{, name}!', 'Hi{ name}, peaceful, isn’t it?', 'Some of the best work is at night.', 'Hey{ name}, nice and quiet now.', 'Good night soon{, name}?',
            'Hello{ name}, it’s late.', 'Almost tomorrow{, name}.', 'You and me{, name}.', 'Up with the stars{, name}.', 'Hi{ name}, take care of you.',
            'Long night{, name}?', 'Hey{ name}, what’s keeping you?', 'Midnight crew{, name}.', 'Evening or morning{, name}?', 'Hey{ name}, rest soon, okay?',
        ],
        any: [
            'Hey{ name}!', 'Hi{ name}!', 'Hello{ name}!', 'Hey there{, name}.', 'Good to see you{, name}.',
            'Welcome back{, name}.', 'There you are{, name}!', 'Oh hey{, name}!', 'Nice to see you{, name}.', 'I’m here{, name}.',
            'What’s up{, name}?', 'How’s it going{, name}?', 'Glad you’re back{, name}.', 'Ready when you are{, name}.', 'Hey{ name}, it’s me.',
            'At your service{, name}.', 'Happy to see you{, name}.', 'Long time, no see{, name}!', 'Hi{ name}, all good?', 'Howdy{, name}!',
            'You’re back{, name}!', 'Hey{ name}, I was waiting.', 'Here we go{, name}.', 'Hi{ name}, how are you?', 'Back to it{, name}?',
            'Hello again{, name}.', 'Hey{ name}, good to have you.', 'Look who it is{, name}!', 'Hi there, friend.', 'Yo{, name}!',
            'Hey{ name}, feeling good?', 'All yours{, name}.', 'Hi{ name}, missed you.', 'Good timing{, name}.', 'Welcome home{, name}.',
            'Home sweet home{, name}.', 'Hey{ name}, I’m all ears.', 'Back on the home screen{, name}.', 'Hi{ name}, what’s the plan?', 'And you’re back{, name}!',
        ],
        monday: ['Happy Monday{, name}!', 'New week{, name}.', 'Monday again{, name}.', 'Fresh week, fresh start{, name}.', 'Let’s own this week{, name}.', 'Monday mode{, name}.', 'Week one, day one{, name}.', 'Hey{ name}, new week ahead.', 'Monday’s here{, name}.', 'Here’s to a good week{, name}.'],
        friday: ['Happy Friday{, name}!', 'It’s Friday{, name}!', 'Friday at last{, name}.', 'Almost the weekend{, name}.', 'TGIF{, name}!', 'Friday feeling{, name}?', 'One more push{, name}.', 'Weekend’s in sight{, name}.', 'Friday mode{, name}.', 'Hey{ name}, it’s Friday!', 'Last stretch{, name}.', 'You made it to Friday{, name}.'],
        weekend: ['Happy weekend{, name}!', 'Weekend mode{, name}.', 'Hey{ name}, it’s the weekend.', 'Working on a weekend{, name}?', 'Happy Saturday{, name}!', 'Happy Sunday{, name}!', 'No rush today{, name}.', 'Slow day{, name}?', 'Hi{ name}, enjoy the weekend.', 'Easy does it{, name}.', 'Weekend hello{, name}.', 'A little break{, name}?', 'Relaxing today{, name}?', 'Weekend project{, name}?', 'Rest day{, name}?'],
    },
    ask: {
        note: [
            'Anything special today?', 'Shall I note something?', 'Anything to remember?', 'Want me to note that down?', 'What shouldn’t I let you forget?',
            'Got something to jot down?', 'Add something to your list?', 'Anything on your to-do list?', 'What’s one thing for today?', 'Need a reminder for anything?',
            'Any plans I should note?', 'Tell me, I’ll remember it.', 'What should I keep track of?', 'Something to add?', 'Anyone you need to call?',
            'Any deadlines coming up?', 'Should I remind you of it?', 'What’s next on your list?', 'Anything due soon?', 'Want to plan tomorrow?',
            'Got a thought to save?', 'A new idea to keep?', 'Anything to pick up later?', 'What’s been on your list?', 'Need to remember a date?',
            'Anything for tomorrow?', 'Something for this week?', 'Birthdays I should note?', 'A meeting to remember?', 'What did you promise someone?',
            'Any errands to note?', 'Bills to remember?', 'Shall I set a reminder?', 'Want a nudge for later?', 'Keep something for later?',
            'What’s your one big thing?', 'Pick a goal for today?', 'Note a win from today?', 'Any exam dates to add?', 'Something you keep forgetting?',
            'Clear your head, tell me.', 'Dump it here, I’ll keep it.', 'One thing to do next?', 'What’s easy to knock off?', 'Add it and forget it?',
        ],
        open: [
            'What’s on your mind?', 'Need a hand with anything?', 'What can I do for you?', 'How can I help?', 'Tell me anything.',
            'What are we doing today?', 'Want me to look something up?', 'Got a question for me?', 'Ask me anything.', 'What’s up?',
            'Anything I can sort out?', 'What should we tackle?', 'Curious about something?', 'What’s new with you?', 'How are you feeling?',
            'Any good news today?', 'Need a quick answer?', 'What are you working on?', 'What’s the plan?', 'Need me to open something?',
            'Which app do you want?', 'Want to find something?', 'Something to search for?', 'Need a mail written?', 'Want a message drafted?',
            'How’s your day going?', 'Stuck on anything?', 'What’s the next step?', 'Thinking about something?', 'Need a second opinion?',
            'Want to talk it through?', 'What would help right now?', 'Anything bothering you?', 'Need to figure something out?', 'What’s your next move?',
            'I’m listening.', 'Go on, try me.', 'Throw me a question.', 'What do you need?', 'What can I take off your plate?',
            'Anything I can handle?', 'What should I open?', 'What are you curious about?', 'Learn something new today?', 'Got a fun fact to find?',
            'Want a quick idea?', 'Need a little inspiration?', 'Want some motivation?', 'Shall I explain something?', 'Need words for a message?',
            'What’s the best thing today?', 'Tell me one good thing.', 'What made you smile today?', 'Need help deciding?', 'What’s keeping you busy?',
            'Should I check something?', 'Something to build today?', 'Got a project in mind?', 'What are we fixing today?', 'Shall we start something?',
        ],
        morning: [
            'What’s first today?', 'What’s the plan this morning?', 'What’s the big thing today?', 'Slept okay?', 'Had breakfast yet?',
            'Ready for the day?', 'What would make today great?', 'Start with the hard one?', 'What’s on for today?', 'Coffee, then what?',
            'One goal for this morning?', 'Morning stretch, maybe?', 'Who do you need to reach?', 'What’s your top priority?', 'What can wait till later?',
            'What are you looking forward to?', 'Any early meetings?', 'Fresh mind, what’s first?', 'Plan the day together?', 'What’s today’s win going to be?',
            'Water before coffee?', 'Quick plan for today?', 'Any classes this morning?', 'What’s due today?', 'Shall we begin?',
        ],
        midday: [
            'Had lunch yet?', 'Time for a break?', 'How’s the day so far?', 'Had enough water?', 'What’s left for today?',
            'Need a quick reset?', 'What’s next after lunch?', 'Feeling good so far?', 'Stretch for a minute?', 'Anything running late?',
            'Halfway, what’s next?', 'What’s gone well so far?', 'One more thing before tea?', 'Need a fresh start?', 'What can you finish now?',
            'Tea time soon?', 'What’s the priority now?', 'Energy okay?', 'Want to change the plan?', 'Anything for this afternoon?',
        ],
        evening: [
            'How was your day?', 'What went well today?', 'Anything for tomorrow?', 'Had dinner yet?', 'Winding down soon?',
            'What’s one good thing today?', 'Ready to call it a day?', 'Plan tomorrow in a minute?', 'Anything left for today?', 'Proud of something today?',
            'Time to relax?', 'What’s for tomorrow morning?', 'What did you learn today?', 'Any wins to note?', 'Need an early reminder?',
            'Good day, overall?', 'What can wait till tomorrow?', 'Anything worth remembering?', 'Tired, or still going?', 'Set up tomorrow now?',
            'What’s still on your mind?', 'Unwind with a breather?', 'Want a quiet minute?', 'Finish one small thing?', 'How are you feeling tonight?',
        ],
        late: [
            'Shall I remind you tomorrow?', 'Time to call it a night?', 'What’s keeping you up?', 'Note it, and sleep on it?', 'Save it for the morning?',
            'One last thing tonight?', 'Set a morning reminder?', 'Want a quick breather?', 'Finish up, or carry on?', 'What’s first tomorrow?',
            'Anything to clear your head?', 'Sleep soon, okay?', 'Want a wind-down minute?', 'Tomorrow’s plan, quickly?', 'Can this wait till morning?',
            'Early start tomorrow?', 'All done for today?', 'What’s on your mind tonight?', 'Tell me, then get some rest.', 'Anything for tomorrow’s you?',
        ],
        weekend: ['Doing anything fun today?', 'Any weekend plans?', 'What’s fun this weekend?', 'Taking it easy today?', 'A side project today?', 'Time for yourself today?', 'Anything for next week?', 'Going out anywhere?', 'What’s the fun plan?', 'A slow day, or a busy one?', 'Anything to get ahead on?', 'Rest, or build something?'],
        monday: ['What’s the plan this week?', 'One big goal this week?', 'What’s first this week?', 'What’s due this week?', 'Set up the week together?', 'What would make this week great?'],
        friday: ['Any weekend plans?', 'What can you finish today?', 'One last thing this week?', 'What’s left before the weekend?', 'Plan for Monday now?', 'What was this week’s win?', 'Clear the list before Friday ends?', 'What’s fun this weekend?'],
        focus: [
            'Ready for 25 minutes of focus?', '25 quiet minutes?', 'Shall we focus for a bit?', 'Start a focus session?', 'Deep work, 25 minutes?',
            'One thing, 25 minutes?', 'Beat the clock on your list?', 'Quick sprint on your list?', 'Focus time, what do you say?', 'Let’s get one thing done?',
            '25 minutes, phone away?', 'Fancy a focus round?', 'Knock one off your list?', 'Start with the next to-do?', 'Quiet time for your list?',
            'Shall I start the timer?', 'Timer on, distractions off?', 'A short sprint now?',
        ],
        day: [
            'Want today’s plan?', 'Shall I run through your day?', 'See what’s coming up?', 'Any exams soon? Ask me.', 'What’s on? I can check.',
            'Anything due soon? Tap me.', 'Check your dates for you?', 'Shall I look at your dates?', 'Want the day in one line?', 'Curious what’s next?',
            'Ask me which exam is next.', 'Ask me what’s on tomorrow.',
        ],
        mail: [
            '{mails}. Read them?', '{mails}. Want the main point?', '{mails} waiting for you.', 'You’ve got {mails}.', '{mails}. Shall I check?',
            '{mails} came in.', 'Want to hear about {mails}?', '{mails}. Anything important?', 'I spotted {mails}.', 'Take a look at {mails}?',
            '{mails}. Quick summary?', '{mails}. Shall we see?',
        ],
        progress: [
            '{done} done, {open} to go. Nice pace!', '{done} done already. Keep going!', 'Only {open} left today.', '{done} ticked off. Love it!', '{open} to go. You’ve got this.',
            '{done} down, {open} left.', 'Nice! {done} done today.', 'You’re on a roll: {done} done.', 'Next one? {open} left.', '{done} finished. Well done!',
            '{open} left. Almost there?', 'Good going, {done} done.', '{done} done. What’s next?', 'That’s {done} today. Great!', 'Just {open} more to clear.',
            '{done} wins so far today.', 'Steady work: {done} done.', '{open} more and you’re free.', 'Look at you: {done} done!', 'Keep it up, {open} to go.',
        ],
        allDone: [
            'All done today. Well played!', 'List cleared. Nice work!', 'Nothing left. Well done!', 'You finished it all!', 'All clear. Enjoy your day.',
            'Every box ticked!', 'That’s everything. Great job!', 'List is empty. Lovely.', 'All done. What’s next?', 'You cleared the lot!',
            'Done and done. Nice!', 'Nothing left to do. Rest?', 'All wrapped up. Bravo!', 'Clean sheet today!', 'What a day. All done!',
        ],
    },
};

const HELLO_SEEN_KEY = 'fyx-hello-seen';
const HELLO_REMEMBERS = 420;

const helloCount = (n, one) => `${n} new ${one}${n === 1 ? '' : 's'}`;

/** A line from the kit with today's name and numbers in it. */
function helloFill(line, c = {}) {
    return line
        .replace('{, name}', c.name ? `, ${c.name}` : '')
        .replace('{ name}', c.name ? ` ${c.name}` : '')
        .replace('{mails}', helloCount(c.newMail || 0, 'mail'))
        .replace('{done}', String(c.done || 0))
        .replace('{open}', String(c.open || 0));
}

const helloHour = (hour) => (hour >= 23 || hour < 5 ? 'late' : hour < 12 ? 'morning' : hour < 17 ? 'midday' : 'evening');

/** The kinds of line that suit this moment, with how likely each is: a time of day counts for more than a line for any time. */
function helloPools(kind, c) {
    const now = new Date(c.now);
    const part = helloHour(now.getHours());
    const day = now.getDay();
    const week = day === 1 ? 'monday' : day === 5 ? 'friday' : day === 0 || day === 6 ? 'weekend' : null;
    if (kind === 'first') {
        return [[`first.${part}`, 5], ['first.any', 2], ...(week && part !== 'late' ? [[`first.${week}`, 2]] : [])];
    }
    const late = part === 'late';
    return [
        ...(c.newMail ? [['ask.mail', 3]] : []),
        ...(c.done && c.open ? [['ask.progress', 3]] : []),
        ...(c.done && !c.open ? [['ask.allDone', 3]] : []),
        ...(c.nextTodo && !late ? [['ask.focus', 2]] : []),
        [`ask.${part}`, 4],
        ['ask.day', 3],
        ['ask.note', 3],
        ['ask.open', 3],
        ...(week && !late ? [[`ask.${week}`, 2]] : []),
    ];
}

/** What pressing a line does. */
const HELLO_ACTS = { mail: 'hellomail', day: 'helloday', focus: 'focus', note: 'addtodo', late: 'addtodo', allDone: 'addtodo' };

/**
 * The next thing to say: a kind that suits the moment, then a line of it not said lately. Only when every line of a kind has
 * had its turn may they come round again. `seen` is a list of what was said, oldest first, and is added to.
 */
function helloPick(kind, c, seen, roll = Math.random) {
    // The weekend lines are shared by both days: "Happy Sunday" is not said on a Saturday, nor the other way round.
    const notToday = new Date(c.now).getDay() === 6 ? 'Sunday' : 'Saturday';
    const pools = helloPools(kind, c).map(([path, weight]) => {
        const [group, name] = path.split('.');
        const lines = HELLO_KIT[group][name].filter((line) => name !== 'weekend' || !line.includes(notToday));
        const fresh = lines.filter((line) => !seen.includes(line));
        return { name, weight, lines: fresh.length ? fresh : lines };
    });
    const total = pools.reduce((sum, p) => sum + p.weight, 0);
    let at = roll() * total;
    const pool = pools.find((p) => (at -= p.weight) < 0) || pools[0];
    const line = pool.lines[Math.floor(roll() * pool.lines.length)];
    seen.push(line);
    seen.splice(0, Math.max(0, seen.length - HELLO_REMEMBERS));
    const text = helloFill(line, c);
    if (kind === 'first') {
        return text;
    }
    const act = HELLO_ACTS[pool.name] || 'askopen';
    return { bold: text, act, ...(act === 'focus' ? { id: c.nextTodo, min: 25 } : {}) };
}

/**
 * What the folded pill goes through, in order: what needs them first. A mail is named, never just "needs you today", because
 * the point of the pill is to know at a glance. kind is what pressing it opens.
 */
function pillItems({ status, mails = [], todos = [], done = 0, open = 0, focusLeft = '' }) {
    const mail = (m) => ({
        key: `mail:${m.uid}`,
        kind: 'mail',
        uid: m.uid,
        urgent: !!m.urgent,
        fresh: !!m.isNew,
        text: `${m.isNew ? 'New: ' : ''}${m.headline && m.headline !== m.subject ? `${m.headline}: ` : ''}${m.subject}`,
    });
    const items = [];
    if (status?.state === 'waiting') {
        items.push({ key: 'agent', kind: 'agent', urgent: true, text: `Needs your OK: ${status.label || status.task}` });
    }
    items.push(...mails.filter((m) => m.urgent).map(mail));
    if (status && status.state !== 'waiting') {
        items.push({ key: 'agent', kind: 'agent', text: `${status.word}${status.left ? ` (${status.left})` : ''}: ${status.task}` });
    }
    if (focusLeft) {
        items.push({ key: 'focus', kind: 'today', text: `Focus: ${focusLeft} left` });
    }
    items.push(...mails.filter((m) => !m.urgent).map(mail));
    items.push(...todos.slice(0, 3).map((t) => ({ key: `todo:${t.id}`, kind: 'today', text: t.when ? `To-do: ${t.text}, ${t.when}` : `To-do: ${t.text}` })));
    if (done || open) {
        items.push({ key: 'day', kind: 'today', text: open ? `${done} of ${done + open} done today` : `All ${done} done today. Well played!` });
    }
    return items;
}

/** One key's effect on what is typed. Pure, so all of it can be tested. */
function editBox({ text = '', at = text.length, all = false }, k) {
    const caret = Math.max(0, Math.min(at, text.length));
    const put = (words) => (all ? { text: words, at: words.length, all: false } : { text: text.slice(0, caret) + words + text.slice(caret), at: caret + words.length, all: false });
    if (k.ch) {
        return put(k.ch);
    }
    if (k.paste !== undefined) {
        return put(String(k.paste));
    }
    if (all && (k.key === 'back' || k.key === 'del' || k.key === 'wordback')) {
        return { text: '', at: 0, all: false };
    }
    switch (k.key) {
        case 'back':
            return caret ? { text: text.slice(0, caret - 1) + text.slice(caret), at: caret - 1, all: false } : { text, at: caret, all: false };
        case 'wordback': {
            const before = text.slice(0, caret).replace(/\S*\s*$/, '');
            return { text: before + text.slice(caret), at: before.length, all: false };
        }
        case 'del':
            return { text: text.slice(0, caret) + text.slice(caret + 1), at: caret, all: false };
        case 'left':
            return { text, at: all ? 0 : Math.max(0, caret - 1), all: false };
        case 'right':
            return { text, at: all ? text.length : Math.min(text.length, caret + 1), all: false };
        case 'home':
            return { text, at: 0, all: false };
        case 'end':
            return { text, at: text.length, all: false };
        case 'all':
            return { text, at: text.length, all: !!text };
        default:
            return { text, at: caret, all };
    }
}

if (typeof module !== 'undefined') {
    module.exports = { HELLO_KIT, HELLO_SEEN_KEY, helloPick, helloFill, helloPools, pillItems, editBox };
}
