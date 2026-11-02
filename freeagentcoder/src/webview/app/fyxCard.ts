import type { ToWebview } from '../../shared/protocol';
import { button, h, send } from './dom';
import { icon, type IconName } from './icons';

/**
 * Fyx, shown where FreeAgentCoder users look: a button in the panel's header (once Fyx can be had, or is already on
 * this computer) and a card that fits one frame: what it is, Get (or its state) at the top, four points, what stays on
 * the computer, and its shortcuts, with the longer explanations folded last. Every line describes what Fyx does; keep
 * it that way when Fyx changes.
 */

type FyxState = Omit<Extract<ToWebview, { type: 'fyx' }>, 'type'>;

const DOES: { icon: IconName; text: string }[] = [
    { icon: 'pulse', text: 'See task progress from any app' },
    { icon: 'check', text: 'Allow or Deny from anywhere' },
    { icon: 'target', text: 'Show it a problem; it gets fixed' },
    { icon: 'history', text: 'Your day, when the laptop opens' },
];

/** The longer explanations, for whoever wants them: folded, at the very end. */
const MORE = [
    'While you are in another app, a slim bar shows the step, the time and about how long is left. A card opens only when the agent needs your OK or has a result. It stays quiet for short tasks and over full-screen windows.',
    'Your to-dos, its settings and what the agent is doing live in your user folder. It talks to VS Code through files only the two of them can sign.',
];

let state: FyxState | undefined;
let open: HTMLElement | undefined;
let closeOpen: (() => void) | undefined;
const headerButton = h('button', { class: 'icon-btn fyx-btn', hidden: true, attrs: { type: 'button', title: 'Fyx: FreeAgentCoder on your desktop', 'aria-label': 'Fyx: FreeAgentCoder on your desktop' } }, icon('fyx'));
headerButton.addEventListener('click', () => {
    openFyx();
    // What the card says is checked again now: Fyx may have been started or quit since the panel opened.
    send({ type: 'fyxState' });
});
// Back in view: Fyx may have been installed, started or quit meanwhile.
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && send({ type: 'fyxState' }));

/** The header's Fyx button: hidden until Fyx can be had or is already here. */
export function fyxButton(): HTMLButtonElement {
    return headerButton;
}

export function setFyx(next: FyxState): void {
    const changed = JSON.stringify(next) !== JSON.stringify(state);
    state = next;
    headerButton.hidden = !(next.out || next.installed);
    headerButton.classList.toggle('on', next.installed && next.running);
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
          ? button('Get Fyx for Windows', 'primary fyx-get', () => {
                send({ type: 'getFyx' });
                close();
            })
          : null;

    const dialog = h(
        'div',
        { class: 'crocs-dialog fyx-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'fyx-title' } },
        h('div', { class: 'crocs-head' }, h('span', { class: 'crocs-badge fyx-badge' }, icon('fyx')), h('div', {}, h('h2', { attrs: { id: 'fyx-title' }, text: 'Fyx' }), h('div', { class: 'crocs-sub', text: 'On your desktop' })), closeButton),
        h('p', { class: 'crocs-intro fyx-intro', text: 'Your coding agent’s companion outside VS Code, not another chat assistant.' }),
        top,
        h('ul', { class: 'fyx-does' }, ...DOES.map((d) => h('li', {}, h('span', { class: 'fyx-ic' }, icon(d.icon)), h('span', { text: d.text })))),
        h(
            'section',
            { class: 'fyx-local' },
            h('h3', {}, icon('lock'), h('span', { text: 'Its data stays on this computer' })),
            h('p', { text: 'No Fyx account, no Fyx server. What you ask goes only to the AI provider of your own key.' }),
        ),
        h('div', { class: 'fyx-keys' }, h('span', { class: 'fyx-key' }, 'Open', keyChip(s.keys.bar)), h('span', { class: 'fyx-key' }, 'Show it', keyChip(s.keys.show))),
        h(
            'details',
            { class: 'fyx-more' },
            h('summary', { text: 'More about Fyx' }),
            ...MORE.map((text) => h('p', { text })),
            h('p', { text: 'Show it: press its keys, drag a box round anything on screen, and FreeAgentCoder gets the picture and fixes it.' }),
            h('p', { text: s.installed ? 'Change the shortcuts, its look and when it shows up in Fyx’s Settings.' : 'Once it is installed, you can change the shortcuts, its look and when it shows up in its Settings.' }),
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
