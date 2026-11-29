'use strict';

/**
 * Understanding what the person said or typed, and turning it into a few safe actions. A model reads the request
 * (with the person's own free Groq key) and answers with a plan in JSON; the plan is checked here against a fixed
 * list of actions before anything happens, so the model can open an app or add a to-do, never run a command.
 * Without a key, or when the model cannot be reached, the plain rules in commands.js do the same for the clear cases.
 */

const { interpret } = require('./commands');
const { validAddress } = require('./mail');

const ACTIONS = new Set(['timer', 'media', 'volume', 'whats_on', 'open_app', 'open_folder', 'open_url', 'web_search', 'add_todo', 'remind', 'complete_todo', 'vscode_task', 'run_project', 'open_project', 'suggest_vscode', 'read_mail', 'find_mail', 'compose_mail', 'compose_message']);
/** Work that goes to FreeAgentCoder in VS Code: offered, not done, while the person has chosen Desktop. */
const VSCODE_WORK = new Set(['vscode_task', 'run_project']);
const PLACES = new Set(['downloads', 'documents', 'desktop', 'pictures', 'music', 'videos', 'home']);
/** A request may hold several jobs ("two to-dos and open Spotify"); more than this is not one request. */
const MAX_ACTIONS = 6;

const SYSTEM = `You are Fyx, the desktop assistant of FreeAgentCoder, for a developer on Windows. You turn what the person typed or said into a short reply and a few actions. Speech-to-text makes mistakes: read the request for what was meant.

Answer with JSON only, exactly: {"reply": "...", "actions": [ ... ]}

Actions you may use (one for each thing asked, at most 6, in order):
- {"type":"open_app","name":"<app>"}: open an installed app by its usual name (File Explorer, Chrome, Spotify, Settings, Calculator, VS Code...).
- {"type":"open_folder","place":"<place>"}: a folder; place is downloads, documents, desktop, pictures, music, videos or home. Or {"type":"open_folder","project":"<project>"} to see a project's files.
- {"type":"open_url","url":"https://..."}: a website the person named.
- {"type":"web_search","query":"..."}: look something up on the web.
- {"type":"add_todo","text":"..."}: only when the person wants to remember or plan something to do.
- {"type":"remind","text":"...","minutes":30} or {"type":"remind","text":"...","time":"17:00"}: a reminder at a time (24-hour time).
- {"type":"complete_todo","text":"..."}: the person says they finished one of their to-dos.
- {"type":"timer","do":"start","minutes":2} (or "seconds":30): a countdown on Fyx's island at the top of the screen, like a phone's timer. {"type":"timer","do":"pause|resume|stop"} for the one running. A timer, a countdown or "N minutes" of something is this, not a reminder.
- {"type":"media","do":"play|pause|next|previous|mute"}: the music or video playing on this computer (Spotify, YouTube, any player).
- {"type":"volume","level":40} to set the computer's volume (0 to 100), {"type":"volume","step":10} or {"type":"volume","step":-10} to turn it up or down, {"type":"volume","mute":true|false} for sound off or on.
- {"type":"vscode_task","text":"...","project":"<project or empty>"}: coding work for FreeAgentCoder in VS Code (build, fix, add a feature, explain or test code, git, zip). Write the request clearly for the coding agent.
- {"type":"run_project","project":"<project>"}: start a project's app.
- {"type":"open_project","project":"<project>"}: open a project in VS Code.
- {"type":"suggest_vscode","text":"..."}: coding work, when the person has chosen Desktop (see below): offered to them as a button, not sent.
- {"type":"whats_on","when":"today|tomorrow|week|any","about":"exam|interview|deadline|meeting|event|"}: the person asks what they have, or when something is: an exam, a test, an interview, a deadline, a meeting, or their day. Fyx answers from their mail and to-dos on this computer; you never see them, so never say you don't know: use this, even if the words came out oddly.
- {"type":"read_mail"}: the person asks about their email or Gmail. Fyx tells them the main point itself, on this computer; you never see what any mail says, so never describe or summarise it.
- {"type":"find_mail","words":["..."]}: the person wants something that is in a mail, such as the login for an exam. "words" are a few words the mail would hold, including the name of any site they gave. It is found and shown to them on screen; you never see it.
- {"type":"compose_mail","to":"<email address or empty>","subject":"...","body":"..."}: write an email for them. They see it and press Send themselves. Write it as they would, ready to send. Use "to" only for an address they gave: never make one up, and leave it empty if they only gave a name.
- {"type":"compose_message","to":"<phone number or empty>","body":"..."}: write a WhatsApp message the same way. Only a number they gave goes in "to".

Rules:
- Take only the actions the request asks for. Never add one it did not ask for.
- A question about the coding task, the agent or the build (how far, is it done, what is it doing): answer from "FreeAgentCoder now" above, with no action.
- Never say you did, or will do, anything no action here does. You have no alarm, no system tray, no settings and no other app's controls: say in a few words what you can do instead. Never send the person to look for something somewhere else.
- You cannot read WhatsApp messages or any other chat, as those apps do not allow it: say so if asked. Nothing is ever sent by you: the person presses Send.
- One request often holds several jobs: split it. "Learn unit 3 of software testing and disaster" is two to-dos; "open spotify and remind me at 6 to stretch" is two actions.
- Write each to-do as a clear, complete task in the person's words, spelled right: expand shorthand ("u3" is Unit 3) and complete a name from their other to-dos or projects ("disaster" next to a "Disaster Management" to-do is Disaster Management). Keep "tomorrow" or a day when they said one.
- "I have to", "I need to", "I should", "don't let me forget", or a plan for later: add a to-do (a reminder instead when a time is given).
- A greeting, thanks, small talk, or a question you can answer yourself (the time, the date, a quick fact, what you can do) gets a reply and no actions.
- Never make a to-do out of a greeting, a question or a command.
- Use only the projects listed; if the person names another, ask in the reply.
- If the request is unclear, ask one short question in the reply and take no action.
- If what was said is only names or a list of words with no request in it, it was not a request: take no action and ask what they would like. Speech-to-text invents such lists from silence.
- Open or start only what was clearly asked for by name. Never open several projects unless each one was asked for.
- When "Send coding work to" says Desktop, never use vscode_task or run_project: use suggest_vscode for coding work and say in the reply that it is for FreeAgentCoder in VS Code.
- Coding work means changing, building or running code in a project, and nothing else. Exams, study, to-dos, mail, plans, questions and small talk are never coding work: do not offer VS Code for them or mention it.

Example. Open to-dos: "Study Disaster Management Unit 2". The person said: "add a to do i have to learn unit3 from software testing and disaster"
{"reply":"Added two to-dos: Software Testing and Disaster Management, Unit 3.","actions":[{"type":"add_todo","text":"Learn Unit 3 of Software Testing"},{"type":"add_todo","text":"Learn Unit 3 of Disaster Management"}]}
- If the person asks to get or add a key (a Groq key, an API key), open https://console.groq.com/keys with open_url and say that is where to create one, free.
- Talk like a person in a conversation: answer what was actually said, in one or two short sentences, and never recite a script. Ask back only when you really need to. Use the person's language.
- "Just before" is this same conversation. A follow-up carries on from it: work out "it", "that" and "the second one" from there, and never start over or repeat yourself.
- Be warm, cheerful and respectful, a friend on their side. Never say "that's a shame", "unfortunately" or "sorry to hear": if something did not work out, say so lightly and turn to what is next.`;

/** The request with what Fyx knows about this moment: the time, the projects and the open to-dos. */
function messages(text, ctx) {
    const now = new Date(ctx.now);
    const lines = [
        `Now: ${now.toLocaleString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })}`,
        `Projects: ${ctx.projects.length ? ctx.projects.map((p) => p.name).join(', ') : 'none yet'}`,
        `Open to-dos: ${ctx.todos.length ? ctx.todos.slice(0, 12).map((t) => `"${t.text}"`).join(', ') : 'none'}`,
        `Send coding work to: ${ctx.target === 'vscode' ? 'VS Code' : 'Desktop'}`,
        ...(ctx.task ? [`FreeAgentCoder now: ${ctx.task}`] : []),
        ...(ctx.history?.length ? ['Just before (the person, then you):', ...ctx.history.map((t) => `- ${JSON.stringify(t.said)} -> ${JSON.stringify(t.reply)}`)] : []),
        `The person ${ctx.spoken ? 'said' : 'typed'}: ${JSON.stringify(text)}`,
    ];
    return [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: lines.join('\n') },
    ];
}

function str(value, max = 300) {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** A project the plan names, held to the ones that exist. */
function projectOf(name, projects) {
    const wanted = str(name).toLowerCase().replace(/[\s_-]+/g, '');
    if (!wanted) {
        return undefined;
    }
    const key = (p) => p.name.toLowerCase().replace(/[\s_-]+/g, '');
    return projects.find((p) => key(p) === wanted) || projects.find((p) => key(p).includes(wanted) || wanted.includes(key(p)));
}

/**
 * The model's answer, checked: only known actions, each with what it needs, projects that exist, web addresses only.
 * Undefined when the answer is not a plan at all.
 */
function parsePlan(raw, projects = [], target = 'desktop') {
    const text = String(raw || '');
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start) {
        return undefined;
    }
    let plan;
    try {
        plan = JSON.parse(text.slice(start, end + 1));
    } catch {
        return undefined;
    }
    const actions = [];
    for (const a of Array.isArray(plan.actions) ? plan.actions : []) {
        if (!a || !ACTIONS.has(a.type) || actions.length >= MAX_ACTIONS) {
            continue;
        }
        // Chosen Desktop: coding work is offered as a button, never sent by itself.
        if (target === 'desktop' && VSCODE_WORK.has(a.type)) {
            const text = a.type === 'run_project' ? `Run ${str(a.project) || 'it'}` : str(a.text, 2000);
            if (text) {
                actions.push({ type: 'suggest_vscode', text, ...(projectOf(a.project, projects) ? { project: projectOf(a.project, projects) } : {}) });
            }
            continue;
        }
        const project = projectOf(a.project, projects);
        switch (a.type) {
            case 'open_app':
                if (str(a.name, 80)) {
                    actions.push({ type: 'open_app', name: str(a.name, 80) });
                }
                break;
            case 'open_folder':
                if (project) {
                    actions.push({ type: 'open_folder', project });
                } else if (PLACES.has(str(a.place).toLowerCase())) {
                    actions.push({ type: 'open_folder', place: str(a.place).toLowerCase() });
                }
                break;
            case 'open_url': {
                const url = str(a.url, 500);
                if (/^https?:\/\/[^\s]+$/i.test(url)) {
                    actions.push({ type: 'open_url', url });
                }
                break;
            }
            case 'web_search':
                if (str(a.query)) {
                    actions.push({ type: 'web_search', query: str(a.query) });
                }
                break;
            case 'timer': {
                const what = ['start', 'pause', 'resume', 'stop'].includes(a.do) ? a.do : Number(a.minutes) > 0 || Number(a.seconds) > 0 ? 'start' : '';
                const seconds = Math.round((Number(a.minutes) || 0) * 60 + (Number(a.seconds) || 0));
                if (what === 'start' && seconds >= TIMER_MIN_S && seconds <= TIMER_MAX_S) {
                    actions.push({ type: 'timer', do: 'start', seconds });
                } else if (what && what !== 'start') {
                    actions.push({ type: 'timer', do: what });
                }
                break;
            }
            case 'volume': {
                const level = Number(a.level);
                const step = Number(a.step);
                if (typeof a.mute === 'boolean') {
                    actions.push({ type: 'volume', mute: a.mute });
                } else if (a.level !== undefined && Number.isFinite(level)) {
                    actions.push({ type: 'volume', level: Math.max(0, Math.min(100, Math.round(level))) });
                } else if (Number.isFinite(step) && step !== 0) {
                    actions.push({ type: 'volume', step: Math.max(-100, Math.min(100, Math.round(step))) });
                }
                break;
            }
            case 'media': {
                const what = MEDIA_DO[String(a.do || '').toLowerCase()];
                if (what) {
                    actions.push({ type: 'media', do: what });
                }
                break;
            }
            case 'add_todo':
            case 'complete_todo':
                if (str(a.text)) {
                    actions.push({ type: a.type, text: str(a.text) });
                }
                break;
            case 'remind': {
                const minutes = Number(a.minutes);
                const time = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(str(a.time, 5));
                if (str(a.text) && ((minutes >= 1 && minutes <= 7 * 24 * 60) || time)) {
                    actions.push({ type: 'remind', text: str(a.text), ...(time ? { time: time[0] } : { minutes: Math.round(minutes) }) });
                }
                break;
            }
            case 'vscode_task':
                if (str(a.text, 2000)) {
                    actions.push({ type: 'vscode_task', text: str(a.text, 2000), ...(project ? { project } : {}) });
                }
                break;
            case 'run_project':
            case 'open_project':
                if (project) {
                    actions.push({ type: a.type, project });
                }
                break;
            case 'suggest_vscode':
                if (str(a.text, 2000)) {
                    actions.push({ type: 'suggest_vscode', text: str(a.text, 2000), ...(project ? { project } : {}) });
                }
                break;
            case 'read_mail':
                actions.push({ type: 'read_mail' });
                break;
            case 'whats_on':
                actions.push({ type: 'whats_on', when: ['today', 'tomorrow', 'week', 'any'].includes(a.when) ? a.when : 'today', about: ['exam', 'interview', 'deadline', 'meeting', 'event'].includes(a.about) ? a.about : '' });
                break;
            case 'find_mail': {
                const words = (Array.isArray(a.words) ? a.words : []).map((w) => str(w, 40)).filter(Boolean).slice(0, 6);
                if (words.length) {
                    actions.push({ type: 'find_mail', words });
                }
                break;
            }
            case 'compose_mail':
                actions.push({ type: 'compose_mail', to: validAddress(a.to) ? str(a.to, 200) : '', subject: str(a.subject, 200), body: str(a.body, 6000) });
                break;
            case 'compose_message':
                actions.push({ type: 'compose_message', to: /^[+\d][\d\s()-]{5,20}$/.test(str(a.to, 30)) ? str(a.to, 30) : '', body: str(a.body, 6000) });
                break;
        }
    }
    return { reply: str(plan.reply, 400), actions };
}

/** The island's timer: from five seconds to three hours. */
const TIMER_MIN_S = 5;
const TIMER_MAX_S = 3 * 60 * 60;
const MEDIA_DO = { play: 'play', resume: 'play', pause: 'pause', stop: 'pause', next: 'next', skip: 'next', previous: 'prev', prev: 'prev', back: 'prev', mute: 'mute', unmute: 'mute' };
const NUMBER_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, 'twenty five': 25, thirty: 30, forty: 40, 'forty five': 45, fifty: 50, sixty: 60, ninety: 90 };
const AMOUNT = String.raw`(\d+(?:\.\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty(?:[ -]five)?|thirty|forty(?:[ -]five)?|fifty|sixty|ninety)`;
const UNIT = '(s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?)';
// "2 min timer", "start a 5 minute timer", "set a timer for 30 seconds", "timer 10 min", "countdown 2 minutes".
const TIMER_BEFORE = new RegExp(String.raw`^(?:(?:set|start|put|create|make|give me|run)\s+)?(?:me\s+)?(?:a\s+|an\s+)?${AMOUNT}[\s-]*${UNIT}\s+(?:timer|countdown)(?:\s+please)?$`, 'i');
const TIMER_AFTER = new RegExp(String.raw`^(?:(?:set|start|put|create|make|run)\s+)?(?:me\s+)?(?:a\s+|the\s+)?(?:timer|countdown)\s+(?:for\s+|of\s+)?${AMOUNT}[\s-]*${UNIT}(?:\s+please)?$`, 'i');
const TIMER_DO = /^(stop|cancel|end|clear|pause|hold|resume|continue|unpause)\s+(?:the\s+|my\s+)?(?:timer|countdown)$/i;
const MEDIA_LINE = /^(play|resume|pause|stop|next|skip|previous|prev|go back|mute|unmute)(?:\s+(?:the\s+|this\s+|my\s+|a\s+)?(?:music|song|track|video|audio|sound|playback|media|it))?(?:\s+(?:song|track|video))?$/i;
// "volume 40", "set the volume to 40%", "volume up", "turn it down", "louder", "a bit quieter".
const VOLUME_TO = /^(?:set\s+|make\s+|put\s+)?(?:the\s+)?(?:volume|sound)\s+(?:to\s+|at\s+)?(\d{1,3})\s*%?$/i;
const VOLUME_STEP = /^(?:(?:turn|put)\s+(?:it|the\s+(?:volume|sound|music))\s+(up|down)|(?:volume|sound)\s+(up|down)|(?:a\s+(?:bit|little)\s+)?(louder|quieter|softer))(?:\s+please)?$/i;

/** Seconds in "2 min", "thirty seconds", "an hour". */
function seconds(amount, unit) {
    const n = Number(amount) || NUMBER_WORDS[String(amount).toLowerCase().replace('-', ' ')] || 0;
    const per = /^h/i.test(unit) ? 3600 : /^m/i.test(unit) ? 60 : 1;
    return Math.round(n * per);
}

/** "2 min", "30 sec", "1 hr 30 min": a timer's length in words. */
function timerWords(total) {
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return [h ? `${h} hr` : '', m ? `${m} min` : '', s ? `${s} sec` : ''].filter(Boolean).join(' ') || '0 sec';
}

/** A timer or the music, said outright: done at once, with no model (29 Nov: "2 min timer" got a made-up answer). */
function timerOrMedia(line) {
    const set = TIMER_BEFORE.exec(line) || TIMER_AFTER.exec(line);
    if (set) {
        const total = seconds(set[1], set[2]);
        if (total < TIMER_MIN_S || total > TIMER_MAX_S) {
            return { reply: 'A timer can run from 5 seconds to 3 hours.', actions: [] };
        }
        return { reply: `${timerWords(total)} timer, started. It's on the island.`, actions: [{ type: 'timer', do: 'start', seconds: total }] };
    }
    const act = TIMER_DO.exec(line);
    if (act) {
        const what = /^(stop|cancel|end|clear)$/i.test(act[1]) ? 'stop' : /^(pause|hold)$/i.test(act[1]) ? 'pause' : 'resume';
        return { reply: { stop: 'Timer stopped.', pause: 'Timer paused.', resume: 'Timer going again.' }[what], actions: [{ type: 'timer', do: what }] };
    }
    const media = MEDIA_LINE.exec(line);
    if (media) {
        const what = MEDIA_DO[media[1].toLowerCase().replace('go back', 'back')];
        // Mute and unmute are said outright: never a toggle that could do the opposite.
        if (what === 'mute') {
            const on = !/^unmute/i.test(media[1]);
            return { reply: on ? 'Sound off.' : 'Sound on.', actions: [{ type: 'volume', mute: on }] };
        }
        return { reply: { play: 'Playing.', pause: 'Paused.', next: 'Next one.', prev: 'Back one.', mute: 'Done.' }[what], actions: [{ type: 'media', do: what }] };
    }
    const to = VOLUME_TO.exec(line);
    if (to) {
        const level = Math.min(100, Number(to[1]));
        return { reply: `Volume ${level}%.`, actions: [{ type: 'volume', level }] };
    }
    const step = VOLUME_STEP.exec(line);
    if (step) {
        const up = /^(up|louder)$/i.test(step[1] || step[2] || step[3]);
        return { reply: up ? 'Louder.' : 'Quieter.', actions: [{ type: 'volume', step: up ? 10 : -10 }] };
    }
    return undefined;
}

const GREETING = /^(?:hi+|hey+|hello+|hiya|yo|good (?:morning|afternoon|evening)|namaste|thanks?|thank you|ok(?:ay)?|cool)\b[\s!.,]*(?:fyx|there)?[\s!.]*$/i;
const OPEN_APP = /^(?:open|launch|start|show me)\s+(?:the\s+|my\s+)?(.+?)$/i;
const PLACE = /^(?:open|show)\s+(?:my\s+|the\s+)?(downloads|documents|desktop|pictures|music|videos)(?:\s+folder)?$/i;
const MAIL = '(?:e-?mails?|g-?mail|mails?|inbox)';
const WRITE_MAIL = new RegExp(`\\b(?:write|send|draft|compose|reply)\\b.*\\b${MAIL}\\b`, 'i');
const READ_MAIL = new RegExp(`\\b(?:read|check|show|open|see|any|got|new|have|how many|important|priority|unread|latest|recent|last|summari[sz]e|tell)\\b.*\\b${MAIL}\\b`, 'i');
// "Open my mail" asks for the mail itself. Everything else about it is a question: the answer is the main point.
const THE_MAIL_ITSELF = new RegExp(`\\bopen\\b.*\\b${MAIL}\\b|\\bshow\\b.*\\b(?:all|inbox|g-?mail)\\b`, 'i');
const LOGIN_IN_MAIL = /\b(?:id|user\s?name|password|pass|login|credentials?)\b.*\b(?:e-?mails?|mails?|g-?mail|inbox|exams?|assessments?|tests?|interviews?)\b/i;
const WRITE_MESSAGE = /\b(?:write|send|draft|compose)\b.*\b(?:whats\s?app|message|text)\b/i;
const READ_MESSAGE = /\b(?:read|check|show|see|any|got|new)\b.*\b(?:whats\s?app|messages?|chats?|texts?)\b/i;

/** Work that really is for FreeAgentCoder. Anything else offered to VS Code is a model reaching for the nearest thing it can do. */
const CODING_WORK = /\b(?:code|coding|bug|bugs|fix|build|implement|refactor|function|api|repo|git|commit|deploy|npm|app|apps|website|site|web ?page|feature|script|component|project|debug|compile|python|java|javascript|typescript|react|html|css|landing page|dashboard|database|server|vs ?code|freeagentcoder|zip)\b/i;
const TELL_ME_MORE = 'Tell me a little more? I can open apps, note things down, check your mail and dates, or look something up.';
const NAMES_VSCODE = /\b(?:vs ?code|freeagentcoder|coding task)\b/i;

/** Takes back an offer of VS Code for what is not coding, and the words that went with it. */
function withoutStrayCoding(plan, line) {
    if (CODING_WORK.test(line)) {
        return plan;
    }
    const actions = plan.actions.filter((a) => a.type !== 'suggest_vscode' && a.type !== 'vscode_task');
    if (actions.length === plan.actions.length && !NAMES_VSCODE.test(plan.reply)) {
        return plan;
    }
    const reply = String(plan.reply || '').split(/(?<=[.!?])\s+/).filter((part) => !NAMES_VSCODE.test(part)).join(' ').trim();
    return { ...plan, actions, reply: reply || (actions.length ? 'Done.' : TELL_ME_MORE) };
}

/** More than one job in a line: the model splits it. */
const MANY_JOBS = /\b(?:and|then|also|after|before|plus|while|but)\b|[,;&]/i;
const OPEN_NAME = /^(?:open|launch|start)\s+(?:up\s+)?(?:the\s+|my\s+)?([\p{L}\p{N}][\p{L}\p{N} .+#-]{0,30}?)(?:\s+app)?$/iu;
/** Words that point at something said before, or need thought: not the name of an app. */
const NOT_A_NAME = /\b(?:it|that|this|them|those|these|one|ones|file|files|page|link|last|first|next|new|project|mails?|e-?mails?|g-?mail|inbox)\b/i;
const WHAT_TIME = /^(?:what(?:'s|\s+is)?\s+the\s+time(?:\s+now)?|what\s+time\s+is\s+it(?:\s+now)?|time\s+now)$/i;
const WHAT_DATE = /^(?:what(?:'s|\s+is)?\s+(?:the\s+date|today'?s\s+date|the\s+day)(?:\s+today)?|what\s+day\s+is\s+(?:it|today)|today'?s\s+date)$/i;

/**
 * What the words alone make clear, done at once with no model and no tokens: a greeting, the time, opening one thing by
 * name, a to-do or a search said outright. Anything else, or any doubt, is for the model. A free model took 8 to 17 seconds
 * to say hello.
 */
function quickPlan(text, ctx, canOpen = () => false) {
    const line = String(text || '').trim().replace(/[.!?]+$/, '').trim();
    if (!line || line.length > 120) {
        return undefined;
    }
    const now = new Date(ctx.now);
    if (GREETING.test(line)) {
        const hellos = ['Hey! What can I do for you?', 'Hi there! Anything I can help with?', 'Hello! What’s on your mind?'];
        return { reply: /thank/i.test(line) ? 'Anytime! I’m right here.' : hellos[now.getMinutes() % hellos.length], actions: [] };
    }
    if (WHAT_TIME.test(line)) {
        return { reply: `It's ${now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`, actions: [] };
    }
    if (WHAT_DATE.test(line)) {
        return { reply: `It's ${now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}.`, actions: [] };
    }
    const clock = timerOrMedia(line);
    if (clock) {
        return clock;
    }
    if (MANY_JOBS.test(line)) {
        return undefined;
    }
    const place = PLACE.exec(line);
    if (place) {
        return { reply: `Opening your ${place[1].toLowerCase()}.`, actions: [{ type: 'open_folder', place: place[1].toLowerCase() }] };
    }
    const known = interpret(line, ctx.projects);
    if (known.type === 'todo') {
        return { reply: 'Added to your to-dos.', actions: [{ type: 'add_todo', text: known.text }] };
    }
    if (known.type === 'search') {
        return { reply: 'Searching the web.', actions: [{ type: 'web_search', query: known.query }] };
    }
    if (known.type === 'open') {
        return { reply: `Opening ${known.project.name}.`, actions: [{ type: 'open_project', project: known.project }] };
    }
    const named = OPEN_NAME.exec(line)?.[1];
    if (named && !NOT_A_NAME.test(named) && canOpen(named)) {
        return { reply: `Opening ${named}.`, actions: [{ type: 'open_app', name: named }] };
    }
    return undefined;
}

/**
 * The first good answer from any of these. The first starts at once, and another each time `stagger` passes or all that are
 * running have failed; the first to answer wins and the rest are stopped. Nothing here waits past `limit`, so one model that
 * says nothing can never hold up a person sitting there.
 */
function firstGood(jobs, { stagger = 1500, limit = 8000 } = {}) {
    return new Promise((resolve) => {
        const stop = new AbortController();
        let started = 0;
        let ended = 0;
        let finished = false;
        let timer;
        let cut;
        const done = (value) => {
            if (finished) {
                return;
            }
            finished = true;
            clearTimeout(timer);
            clearTimeout(cut);
            stop.abort();
            resolve(value);
        };
        const next = () => {
            clearTimeout(timer);
            if (finished || started >= jobs.length) {
                return;
            }
            const job = jobs[started++];
            timer = setTimeout(next, stagger);
            const failed = () => {
                ended++;
                if (ended >= jobs.length) {
                    done(undefined);
                } else if (ended === started) {
                    next();
                }
            };
            Promise.resolve().then(() => job(stop.signal)).then((value) => (value ? done(value) : failed()), failed);
        };
        if (!jobs.length) {
            done(undefined);
            return;
        }
        cut = setTimeout(() => done(undefined), limit);
        next();
    });
}

/** A plain question about the mail needs no model: quicker, and nothing is used up. Anything more is for the model. */
function plainMailQuestion(text) {
    const line = String(text || '').trim();
    return line.length <= 60 && READ_MAIL.test(line) && !LOGIN_IN_MAIL.test(line) && !WRITE_MAIL.test(line) && !/\b(?:and|then|from|about|for|with)\b/i.test(line);
}

const wantsTheMailItself = (text) => THE_MAIL_ITSELF.test(String(text || ''));

/** The words to look for in the mail: the name of a site the person gave, and what the mail is about. */
function mailWords(line) {
    const site = /https?:\/\/(?:www\.)?([^/.\s]+)/i.exec(line)?.[1];
    const about = line.match(/\b(?:exams?|assessments?|tests?|interviews?|login|password)\b/gi) || [];
    return [...new Set([...(site ? [site] : []), ...about.map((w) => w.toLowerCase())])].slice(0, 6);
}

/**
 * The clear cases without a model: a greeting, opening an app or a place, the commands commands.js knows.
 * fallback: what an unclear line becomes, a to-do on the card or work for FreeAgentCoder in the bar.
 */
function offlinePlan(text, ctx) {
    const line = String(text || '').trim().replace(/[.!?]+$/, '').trim();
    if (!line) {
        return { reply: '', actions: [] };
    }
    if (GREETING.test(line)) {
        return { reply: 'Hi! Tell me what to open, look up, remember or build.', actions: [] };
    }
    // Asking for a key opens the page to make one: this works with no key at all.
    if (/\b(groq|api)\s+key\b|\b(get|add|need)\s+(a|an|my|some)?\s*(free\s+)?key\b/i.test(line)) {
        return { reply: 'Opening Groq, where you can make a free key. Paste it in Settings and there is no daily limit.', actions: [{ type: 'open_url', url: 'https://console.groq.com/keys' }] };
    }
    if (LOGIN_IN_MAIL.test(line)) {
        return { reply: 'Looking in your mail. It stays on this computer.', actions: [{ type: 'find_mail', words: mailWords(line) }] };
    }
    if (WRITE_MAIL.test(line)) {
        const to = /[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+/.exec(line)?.[0] || '';
        return { reply: 'Write it here, and it opens in Gmail for you to send.', actions: [{ type: 'compose_mail', to: validAddress(to) ? to : '', subject: '', body: '' }] };
    }
    if (READ_MAIL.test(line)) {
        return { reply: 'Here is your mail.', actions: [{ type: 'read_mail' }] };
    }
    if (WRITE_MESSAGE.test(line)) {
        return { reply: 'Write it here, and it opens in WhatsApp for you to send.', actions: [{ type: 'compose_message', to: '', body: '' }] };
    }
    if (READ_MESSAGE.test(line)) {
        return { reply: 'WhatsApp and other chat apps don’t let another app read your messages, so I can’t. Your email I can: ask me to read your mail.', actions: [] };
    }
    const place = PLACE.exec(line);
    if (place) {
        return { reply: `Opening your ${place[1].toLowerCase()}.`, actions: [{ type: 'open_folder', place: place[1].toLowerCase() }] };
    }
    const known = interpret(line, ctx.projects);
    switch (known.type) {
        case 'todo':
            return { reply: 'Added to your to-dos.', actions: [{ type: 'add_todo', text: known.text }] };
        case 'search':
            return { reply: 'Searching the web.', actions: [{ type: 'web_search', query: known.query }] };
        case 'open':
            return { reply: `Opening ${known.project.name}.`, actions: [{ type: 'open_project', project: known.project }] };
    }
    if (known.type === 'vscode' && known.folder) {
        const project = ctx.projects.find((p) => p.folder === known.folder);
        return { reply: `Starting ${project?.name || 'it'}.`, actions: [{ type: 'run_project', project }] };
    }
    const app = OPEN_APP.exec(line);
    if (app) {
        return { reply: `Opening ${app[1]}.`, actions: [{ type: 'open_app', name: app[1] }] };
    }
    // Chosen Desktop, only what is really coding is offered to FreeAgentCoder, rather than sent there.
    if (ctx.target !== 'vscode' && ctx.fallback !== 'todo') {
        return CODING_WORK.test(line)
            ? { reply: 'That sounds like work for FreeAgentCoder. Shall I hand it over?', actions: [{ type: 'suggest_vscode', text: line }] }
            : { reply: TELL_ME_MORE, actions: [] };
    }
    return ctx.fallback === 'todo'
        ? { reply: 'Added to your to-dos.', actions: [{ type: 'add_todo', text: line }] }
        : { reply: 'Sent to FreeAgentCoder.', actions: [{ type: 'vscode_task', text: line }] };
}

/** When a reminder is due: in N minutes, or at the next time of day given. */
function dueAt(action, now) {
    if (action.minutes) {
        return now + action.minutes * 60 * 1000;
    }
    const [h, m] = action.time.split(':').map(Number);
    const at = new Date(now);
    at.setHours(h, m, 0, 0);
    return at.getTime() <= now ? at.getTime() + 24 * 60 * 60 * 1000 : at.getTime();
}

module.exports = { SYSTEM, messages, parsePlan, offlinePlan, quickPlan, firstGood, withoutStrayCoding, dueAt, projectOf, plainMailQuestion, wantsTheMailItself };
