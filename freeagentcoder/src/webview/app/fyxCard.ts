import { FYX_BETA } from '../../fyx/beta';
import type { ToWebview, TurnEndReason } from '../../shared/protocol';
import { button, h, send } from './dom';
import buttonPic from './fyx/button.webp';
import dayPic from './fyx/day.webp';
import heroPic from './fyx/hero.webp';
import okPic from './fyx/ok.webp';
import showPic from './fyx/show.webp';
import talkPic from './fyx/talk.webp';
import widgetPic from './fyx/widget.webp';
import { icon } from './icons';
import { FyxIsland } from './fyxIsland';
import { endedHow, liveOf } from './islandView';
import { activeText } from './transcript';

export { endedHow } from './islandView';

/** Fyx's island at the top of the panel (fyxIsland.ts): it greets when the panel opens and follows each task. */
const island = new FyxIsland(
    () => {
        openFyx();
        send({ type: 'fyxState' });
    },
    () => send({ type: 'tryCompanion' }),
    () => send({ type: 'getFyx' }),
);
// Its task buttons: the same Continue the chat's own buttons send (a pause that will pick itself up gets the resume
// card's "Continue now"), and Show in chat for the work, the OK it waits for, or how it ended.
island.onAction = (id) => {
    if (id === 'continue') {
        send({ type: 'continue' });
    } else if (id === 'resume') {
        send({ type: 'resume', now: true });
    } else {
        showInChat(id);
    }
};
// Try Fyx: its small job goes into the chat as if typed (main.ts sends it), and this computer remembers it was tried,
// so the offer is made once. "Tell me when it's out" is remembered too: the hello says so the day it is.
island.onTry = (prompt) => {
    send({ type: 'fyxTry', step: 'tried' });
    window.dispatchEvent(new CustomEvent('fac:try', { detail: prompt }));
};
island.onNotify = () => send({ type: 'fyxTry', step: 'waiting' });

/** The small jobs Try Fyx offers in this folder (tries.ts): none where Fyx's chores are off or no folder is open. */
export function fyxTries(tries: { label: string; prompt: string }[]): void {
    island.setTries(tries);
}

/** Brings into view in the chat what the island points at, with a moment's outline so the eye finds it. */
function showInChat(what: 'showWork' | 'showApproval' | 'showEnd'): void {
    const last = (root: ParentNode, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)].pop();
    const turn = last(document, 'section.turn');
    const target =
        what === 'showApproval'
            ? (last(document, '.card.approval:not(.resolved)') ?? last(document, '.turn.live .status-wrap'))
            : what === 'showWork'
              ? (last(document, '.turn.live .status-wrap') ?? turn)
              : turn && (last(turn, '.card.error-card') ?? last(turn, '.turn-end') ?? turn);
    if (!target) {
        return;
    }
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ block: what === 'showWork' ? 'end' : 'center', behavior: still ? 'auto' : 'smooth' });
    target.classList.add('isle-target');
    setTimeout(() => target.classList.remove('isle-target'), 1_400);
}

/** Get Fyx at work, shown on the island. */
export function fyxInstall(step: { stage: 'downloading' | 'installing' | 'failed'; got?: number; total?: number }): void {
    island.setInstall(step);
}

let islandShown = false;
island.onShown = (shown) => {
    islandShown = shown;
    headerButton.hidden = !FYX_BETA || shown;
};

export function fyxIslandEl(): HTMLElement {
    return island.el;
}

/** The plan as last seen, so an OK given goes back to the step it was on, not to "Working". */
let lastPlan: { status: string; content?: string }[] = [];
/** Steps already done when this part of the task first saw its plan: its pace counts from there (taskTime.ts). */
let planFrom: number | undefined;
/** When the task began, by its own clock, so a replayed chat says when its last task really ended. */
let startedAt = 0;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
/** The Continue a pause sends, or the Wrap up: the same task carried on, under the same words. */
const CONTINUED = /^(?:continue(?: where you left off)?[.!]?$|wrap up now:)/i;

type IslandEvent =
    | { type: 'start'; prompt: string; at?: number }
    | { type: 'estimate'; big: boolean }
    | { type: 'plan'; todos: { status: string; content?: string }[] }
    | { type: 'doing'; tool: string; label: string }
    | { type: 'waiting' }
    | { type: 'resumed' }
    | { type: 'resumeAt'; at?: number }
    | { type: 'end'; reason: TurnEndReason; idle?: boolean; durationMs?: number }
    | { type: 'reset' };

/**
 * A task as the island follows it: started (with its words and its clock), its estimate, its plan, the step it is on,
 * waiting for an OK, a pause that picks itself up, and how it ended. A new chat, or another one opened, clears it.
 */
export function fyxIslandLive(event: IslandEvent): void {
    switch (event.type) {
        case 'start': {
            clearTimeout(idleTimer);
            const continued = CONTINUED.test(event.prompt.trim());
            startedAt = event.at ?? Date.now();
            island.setTask(event.prompt, startedAt, continued);
            // A continued part carries the plan on from where the paused one left it, as the chat's route does.
            if (continued && lastPlan.length) {
                planFrom = lastPlan.filter((t) => t.status === 'completed').length;
                island.setLive(liveOf(lastPlan, planFrom));
            } else {
                lastPlan = [];
                planFrom = undefined;
                island.setLive({ kind: 'working', done: 0, total: 0 });
            }
            return;
        }
        case 'estimate':
            island.setEstimate(event.big);
            return;
        case 'plan':
            lastPlan = event.todos;
            planFrom ??= event.todos.filter((t) => t.status === 'completed').length;
            island.setLive(liveOf(event.todos, planFrom));
            return;
        case 'doing':
            if (event.tool !== 'todo_write') {
                island.setDoing(activeText(event.label));
            }
            return;
        case 'waiting':
            island.setLive({ kind: 'waiting' });
            return;
        case 'resumed':
            island.setLive(lastPlan.length ? liveOf(lastPlan, planFrom) : { kind: 'working', done: 0, total: 0 });
            return;
        case 'resumeAt':
            island.setResumeAt(event.at);
            return;
        case 'reset':
            clearTimeout(idleTimer);
            lastPlan = [];
            planFrom = undefined;
            startedAt = 0;
            island.reset();
            return;
        case 'end': {
            clearTimeout(idleTimer);
            const why = endedHow(event.reason, event.idle);
            island.finish(why, startedAt && event.durationMs !== undefined ? startedAt + event.durationMs : Date.now());
            // A pause or a failure stays in sight, with Continue or Try again, until something new starts; Done and a
            // Stop go quiet after a moment.
            if (why !== 'paused' && why !== 'failed') {
                idleTimer = setTimeout(() => island.setLive({ kind: 'idle' }), 8_000);
            }
        }
    }
}

/**
 * Fyx, shown where FreeAgentCoder users look: a button in the panel's header (once Fyx can be had, or is already on
 * this computer) and a card that shows what it is at a glance: the real widget, Get (or its state) straight under it,
 * then a real picture for each thing it does, what stays on the computer and its shortcuts. Every line and picture is
 * of what Fyx does (the pictures are snapshots of it, in ./fyx); keep it that way when Fyx changes.
 *
 * Many people never notice a small icon. So on the new-chat page only, until the card has been opened once or waved
 * away, the icon says "New" with a light running round it and a tab slides out of the panel's edge, says what Fyx is,
 * and tucks itself away. Nothing moves over the page, and in a chat the icon is just the icon.
 */

type FyxState = Omit<Extract<ToWebview, { type: 'fyx' }>, 'type'>;

const SHOWS: { pic: string; alt: string; title: string; text: string }[] = [
    { pic: widgetPic, alt: 'The Fyx widget: the task the agent is on, with a focus timer beside it', title: 'A widget worth keeping', text: 'Your task, your day and a focus timer, right on the desktop.' },
    { pic: buttonPic, alt: "The floating button with its menu: Ask, Show it, Today, VS Code, New task, Settings", title: 'A button over any app', text: 'Its ring shows what the agent is doing. One tap for the rest.' },
    { pic: okPic, alt: 'A request from the agent, with Allow and Deny buttons', title: 'Your OK, from anywhere', text: 'Allow or Deny without coming back to VS Code.' },
    { pic: showPic, alt: 'A box dragged around part of the screen', title: 'Show it, it gets fixed', text: 'Drag a box round any problem on screen.' },
    { pic: talkPic, alt: 'Fyx listening, with its sphere and the words it hears', title: 'Talk to it', text: 'Tap the sphere or say “Hey Fyx”. It answers out loud.' },
    { pic: dayPic, alt: "Today's to-dos and the coding work left to pick up", title: 'Your day, ready', text: 'To-dos and paused work, the moment the laptop opens.' },
];

/**
 * What sets Fyx apart, each a short line that is true of it today (the owner, 28 Nov): kept out of screenshots,
 * recordings and screen sharing since 0.8.42 (Windows 10 2004 or later, not over Remote Desktop), the task followed
 * over any app, and a friend's conversation when you want one.
 */
const WHY: { icon: 'eyeOff' | 'bolt' | 'spark'; title: string; text: string }[] = [
    { icon: 'eyeOff', title: 'On your screen, never in your stream.', text: 'Record, stream or share your screen in peace: Fyx stays out of the picture.' },
    { icon: 'bolt', title: 'Your work keeps moving.', text: 'The agent’s progress, its questions and results follow you over any app.' },
    { icon: 'spark', title: 'Someone to talk to.', text: 'Between tasks, Fyx talks with you like a friend would, not like a command line.' },
];

/** The longer explanations, for whoever wants them: folded, at the very end. */
const MORE = [
    'While you are in another app, a slim bar shows the step, the time and about how long is left. A card opens only when the agent needs your OK or has a result. It stays quiet for short tasks and over full-screen windows.',
    'Your to-dos, its settings and what the agent is doing live in your user folder. It talks to VS Code through files only the two of them can sign.',
    'Show it: press its keys, drag a box round anything on screen, and FreeAgentCoder gets the picture and fixes it.',
    'Make it yours: three looks and any colour you like for the main tile, the floating button’s shape and size, the shortcuts, and when it shows up. The widget and the button can each be turned off.',
];

/** The tab's line: on the new-chat page, and while a task runs (the moment Fyx is most use: you can leave). */
const EDGE_IDLE = 'Not an ordinary assistant';
const EDGE_TASK = 'Step away: Fyx follows this task for you';
/**
 * Where Fyx already runs (the app, or beside VS Code), the same place says it has the task in hand, live, so the person
 * knows they can go (the owner, 28 Nov: "show another interaction, live: you can carry on with your other tasks, I will
 * keep you updated outside VS Code as well"). Its × puts it away until VS Code starts again.
 */
const EDGE_FOLLOWING = 'Fyx has this task: carry on, I’ll keep you posted outside VS Code';
let taskRunning = false;
let followingClosed = false;

let state: FyxState | undefined;
let open: HTMLElement | undefined;
let closeOpen: (() => void) | undefined;
// In the header from 0.6.9 (held back in 0.6.8), labelled Beta. It opens the card at any time: the teaser, once
// closed, was gone for good, and even the owner could not find it again.
const headerButton = h(
    'button',
    { class: 'icon-btn fyx-btn', hidden: true, attrs: { type: 'button', title: 'Fyx: FreeAgentCoder on your desktop', 'aria-label': 'Fyx: FreeAgentCoder on your desktop' } },
    // Fyx's blue sphere, the same as its island's (the owner, 28 Nov: one blue, not the orange mark).
    h('span', { class: 'fyx-orb isle-sphere', attrs: { 'aria-hidden': 'true' } }),
    // Its name under the orb (the owner, 14 Nov: "Fyx", not "Beta"); the Beta badge is inside the card it opens.
    h('span', { class: 'fyx-beta', text: 'Fyx', attrs: { 'aria-hidden': 'true' } }),
    h('span', { class: 'fyx-new', text: 'New' }),
);
headerButton.addEventListener('click', openFromPage);

const edgeText = h('span', { class: 'fyx-edge-text', text: EDGE_IDLE });
const edgeOpen = h('button', { class: 'fyx-edge-open', attrs: { type: 'button', title: 'See what Fyx is' } }, icon('fyx'), h('span', { class: 'fyx-new', text: 'New' }), edgeText, icon('chevron'));
edgeOpen.addEventListener('click', openFromPage);
const edgeClose = h('button', { class: 'fyx-edge-close', attrs: { type: 'button', title: 'Don’t show this again', 'aria-label': 'Don’t show this again' } }, icon('close'));
edgeClose.addEventListener('click', () => {
    if (edge.classList.contains('following')) {
        // Only the live line goes, for this sitting: the offer to new people is a separate thing.
        followingClosed = true;
        showNew();
        return;
    }
    if (state) {
        state = { ...state, fresh: false };
    }
    showNew();
    send({ type: 'fyxNewDismissed' });
});
const edge = h('div', { class: 'fyx-edge', hidden: true }, edgeOpen, edgeClose);
let onNewChat = false;
let edgeTimer: ReturnType<typeof setTimeout> | undefined;

function openFromPage(): void {
    const wasNew = state?.fresh;
    // Opening the card leaves the tab where it is, tucked: only its × puts it away (the owner, 28 Nov).
    edge.classList.add('tucked');
    openFyx();
    // What the card says is checked again now: Fyx may have been started or quit since the panel opened.
    send({ type: wasNew ? 'fyxOpened' : 'fyxState' });
}

/**
 * The tab shows on the new-chat page, and while a task runs (with a line for that moment), for someone who can have
 * Fyx and has not closed the tab; never where Fyx is already beside VS Code or on the desktop.
 */
function showNew(): void {
    const beside = !!state?.companion?.on && !!state.companion.running;
    const inTask = taskRunning && !onNewChat;
    const offer = FYX_BETA && (onNewChat || taskRunning) && !!state && state.out && !state.installed && !beside && state.fresh;
    // Fyx is already here (the app running, or beside VS Code): during a task, the live line instead of an offer.
    const following = FYX_BETA && inTask && !!state && ((state.installed && state.running) || beside) && !followingClosed;
    const isNew = offer || following;
    headerButton.classList.toggle('fresh', offer && onNewChat);
    edge.classList.toggle('following', following);
    edgeText.textContent = following ? EDGE_FOLLOWING : inTask ? EDGE_TASK : EDGE_IDLE;
    edgeOpen.title = following ? 'Fyx is following this task: open it' : 'See what Fyx is';
    // The island at the top of the panel says all of this now, for everyone (the owner, 28 Nov): the tab stays put away.
    if (FYX_BETA) {
        edge.hidden = true;
        return;
    }
    if (isNew === !edge.hidden) {
        return;
    }
    edge.hidden = !isNew;
    clearTimeout(edgeTimer);
    edge.classList.remove('in', 'tucked');
    if (isNew) {
        // A moment after the page settles it slides out and says what it is; then only "New" stays on the edge.
        edgeTimer = setTimeout(() => {
            edge.classList.add('in');
            edgeTimer = setTimeout(() => edge.classList.add('tucked'), 9_000);
        }, 900);
    }
}

/** The tab on the new-chat page's edge. */
export function fyxEdge(): HTMLElement {
    return edge;
}

/** The new-chat page came or went: a chat keeps the plain icon. */
export function fyxPage(newChat: boolean): void {
    onNewChat = newChat;
    showNew();
}

/** A task started or ended: while one runs, the tab offers to follow it outside VS Code. */
export function fyxTask(running: boolean): void {
    if (taskRunning === running) {
        return;
    }
    taskRunning = running;
    showNew();
}

// Back in view: Fyx may have been installed, started or quit meanwhile.
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && send({ type: 'fyxState' }));

/** The header's Fyx button: hidden until Fyx can be had or is already here. */
export function fyxButton(): HTMLButtonElement {
    return headerButton;
}

/** Fyx has a public download: the home screen shows its Get card in place of the 0.6.8 teaser. */
export function fyxOut(): boolean {
    return !!state?.out;
}

export function setFyx(next: FyxState): void {
    const said = (s?: FyxState) => JSON.stringify(s && [s.out, s.installed, s.running, s.keys]);
    const changed = said(next) !== said(state);
    state = next;
    // There once the panel knows about Fyx, in a build with the beta (0.7.0); Get Fyx and the "New" badge wait for a
    // public download (out).
    // One Fyx sphere on screen at a time (the owner, 29 Nov: "two rounds, one is enough"): the button only while the island is away.
    headerButton.hidden = !FYX_BETA || islandShown;
    headerButton.classList.toggle('on', next.installed && next.running);
    showNew();
    island.setFyx({ installed: next.installed, running: next.running, beside: !!next.companion?.on && !!next.companion.running, out: next.out });
    island.setTrial(next.trial);
    // The first word about Fyx means the panel is up and knows it: the island comes in and says hello.
    island.greet();
    // Drawn again only when something it says has changed.
    if (open && changed) {
        closeOpen?.();
        openFyx();
    }
}

const keyChip = (keys: string) => h('kbd', { class: 'fyx-kbd', text: keys });

export function openFyx(): void {
    if (open || !state) {
        return;
    }
    const s = state;
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    const close = () => {
        overlay.remove();
        open = undefined;
        closeOpen = undefined;
        document.removeEventListener('keydown', onKey, true);
        returnFocus?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            close();
        }
    };
    const closeButton = h('button', { class: 'icon-btn crocs-close', attrs: { type: 'button', 'aria-label': 'Close' } }, icon('close'));
    closeButton.addEventListener('click', close);

    // The one thing to do, first: get it, or where it stands.
    const top = s.installed
        ? h(
              'div',
              { class: `fyx-status ${s.running ? 'on' : ''}` },
              h('span', { class: 'fyx-dot', attrs: { 'aria-hidden': 'true' } }),
              h('span', { text: s.running ? 'On your desktop and running.' : 'Installed, not running. Start it from its desktop shortcut.' }),
          )
        : s.out
          ? h(
                'div',
                { class: 'fyx-getbox' },
                button(s.os === 'mac' ? 'Get Fyx for Mac' : s.os === 'linux' ? 'Get Fyx for Linux' : 'Get Fyx for Windows', 'primary fyx-get', () => {
                    send({ type: 'getFyx' });
                    close();
                }),
                h('div', { class: 'fyx-free', text: s.os === 'mac' || s.os === 'linux' ? 'Free, a beta: opens its download, no account.' : 'Free. One click to install, no account.' }),
            )
          : h(
                'div',
                { class: 'fyx-status' },
                h('span', { class: 'fyx-dot', attrs: { 'aria-hidden': 'true' } }),
                h('span', { text: 'In beta with testers now. The download opens here, with a Get Fyx button, as soon as it is public.' }),
            );

    // Fyx beside VS Code: no install, follows the task over any app, closes with VS Code.
    const beside = !s.installed && s.companion?.available
        ? s.companion.on && s.companion.running
            ? h(
                  'div',
                  { class: 'fyx-beside' },
                  h('div', { class: 'fyx-status on' }, h('span', { class: 'fyx-dot', attrs: { 'aria-hidden': 'true' } }), h('span', { text: 'Beside VS Code now. It closes when VS Code does.' })),
                  button('Turn off', 'secondary small', () => {
                      send({ type: 'companionOff' });
                      close();
                  }),
              )
            : h(
                  'div',
                  { class: 'fyx-beside' },
                  button(s.companion.on ? 'Start it beside VS Code' : 'Try it beside VS Code', 'secondary fyx-try', () => {
                      send({ type: 'tryCompanion' });
                      close();
                  }),
                  h('div', { class: 'fyx-free', text: 'No install: your task’s progress and its OK over any app, and it closes with VS Code.' }),
              )
        : null;

    const dialog = h(
        'div',
        { class: 'crocs-dialog fyx-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'fyx-title' } },
        h('div', { class: 'crocs-head' }, h('span', { class: 'crocs-badge fyx-badge' }, h('span', { class: 'fyx-orb isle-sphere', attrs: { 'aria-hidden': 'true' } })), h('div', {}, h('h2', { attrs: { id: 'fyx-title' } }, 'Fyx ', h('span', { class: 'fyx-beta-chip', text: 'Beta' })), h('div', { class: 'crocs-sub', text: 'Desktop beta, for developers first' })), closeButton),
        h('p', { class: 'crocs-intro fyx-intro' }, h('b', { text: 'Not an ordinary assistant. ' }), 'The teammate that stays: your agent, out of VS Code and on your whole desktop.'),
        // Why it is worth trying, in three lines a person reads at a glance (the owner, 28 Nov).
        h('ul', { class: 'fyx-why' }, ...WHY.map((line) => h('li', {}, icon(line.icon), h('span', {}, h('b', { text: line.title }), ` ${line.text}`)))),
        h(
            'figure',
            { class: 'fyx-hero' },
            h('img', { attrs: { src: heroPic, alt: 'The Fyx widget in three of its looks, with the floating button beside it' } }),
            h('figcaption', { text: 'Classic, Studio, Night' }),
        ),
        top,
        beside,
        h(
            'div',
            { class: 'fyx-shows' },
            ...SHOWS.map((d) => h('div', { class: 'fyx-show' }, h('img', { attrs: { src: d.pic, alt: d.alt } }), h('b', { text: d.title }), h('span', { text: d.text }))),
        ),
        h('p', { class: 'fyx-with', text: 'It works with this panel: your tasks still run here, and Fyx lets you follow and answer them from anywhere.' }),
        h(
            'section',
            { class: 'fyx-local' },
            h('h3', {}, icon('lock'), h('span', { text: 'Its data stays on this computer' })),
            h('p', { text: 'No Fyx account. Your to-dos and settings stay here. What you ask goes to an AI to be understood: through your own key, or FreeAgentCoder’s free allowance, which keeps nothing.' }),
        ),
        h('div', { class: 'fyx-keys' }, h('span', { class: 'fyx-key' }, 'Open', keyChip(s.keys.bar)), h('span', { class: 'fyx-key' }, 'Show it', keyChip(s.keys.show))),
        h(
            'details',
            { class: 'fyx-more' },
            h('summary', { text: 'More about Fyx' }),
            ...MORE.map((text) => h('p', { text })),
        ),
    );
    const overlay = h('div', { class: 'crocs-overlay' }, dialog);
    overlay.addEventListener('click', (event) => event.target === overlay && close());
    document.addEventListener('keydown', onKey, true);
    document.body.append(overlay);
    open = overlay;
    closeOpen = close;
    closeButton.focus();
}
