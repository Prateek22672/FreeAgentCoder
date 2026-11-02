import type { ToWebview } from '../../shared/protocol';
import { button, h, send } from './dom';
import { icon, type IconName } from './icons';

/**
 * Fyx, shown where FreeAgentCoder users look: a button in the panel's header (once Fyx can be had, or is already on
 * this computer) and a short card saying what it is for a developer, what stays on the computer, its shortcuts, and
 * one button to get it. Every line describes what Fyx does; keep it that way when Fyx changes.
 */

type FyxState = Omit<Extract<ToWebview, { type: 'fyx' }>, 'type'>;

const DOES: { icon: IconName; title: string; text: string }[] = [
    { icon: 'pulse', title: 'Follows your tasks', text: "While you're in the browser or another app, a slim bar shows the step, the time and about how long is left. It shows up only when it has something for you." },
    { icon: 'check', title: 'Your OK, from anywhere', text: 'When the agent needs your OK, Allow or Deny right there, without switching back to VS Code.' },
    { icon: 'target', title: 'Show it, don’t type it', text: 'Something wrong on screen? Press the Show it keys, drag a box round it, and FreeAgentCoder fixes it.' },
    { icon: 'history', title: 'Your day, when the laptop opens', text: 'What finished, what is paused, and your to-dos, with a focus timer.' },
];

let state: FyxState | undefined;
let open: HTMLElement | undefined;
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
    state = next;
    headerButton.hidden = !(next.out || next.installed);
    headerButton.classList.toggle('on', next.installed && next.running);
    if (open) {
        open.remove();
        open = undefined;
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

    const status = s.installed
        ? h(
              'div',
              { class: `fyx-status ${s.running ? 'on' : ''}` },
              h('span', { class: 'fyx-dot', attrs: { 'aria-hidden': 'true' } }),
              h('span', { text: s.running ? 'Fyx is on your desktop and running.' : 'Fyx is on this computer, but not running now. Start it from its desktop shortcut.' }),
          )
        : null;
    const action = s.installed
        ? null
        : s.out
          ? button('Get Fyx for Windows', 'primary', () => {
                send({ type: 'getFyx' });
                close();
            }, 'external')
          : null;

    const dialog = h(
        'div',
        { class: 'crocs-dialog fyx-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'fyx-title' } },
        h('div', { class: 'crocs-head' }, h('span', { class: 'crocs-badge fyx-badge' }, icon('fyx')), h('div', {}, h('h2', { attrs: { id: 'fyx-title' }, text: 'Fyx' }), h('div', { class: 'crocs-sub', text: 'FreeAgentCoder on your desktop' })), closeButton),
        h('p', { class: 'crocs-intro', text: 'Not another chat assistant: Fyx is your coding agent’s companion outside VS Code, for when you are in the browser checking what it built, or anywhere else.' }),
        status,
        h('ul', { class: 'fyx-does' }, ...DOES.map((d) => h('li', {}, h('span', { class: 'fyx-ic' }, icon(d.icon)), h('div', {}, h('strong', { text: d.title }), h('p', { text: d.text }))))),
        h(
            'section',
            { class: 'fyx-local' },
            h('h3', {}, icon('lock'), h('span', { text: 'Everything it keeps stays on this computer' })),
            h('p', {
                text: 'Your to-dos, its settings and what the agent is doing live in your user folder. There is no Fyx account and no Fyx server; it talks to VS Code through files only the two of them can sign. When you ask it something in words, that goes to the AI provider of your own key, as in FreeAgentCoder; nothing comes to us.',
            }),
        ),
        h('div', { class: 'fyx-keys' }, h('span', { text: 'Open Fyx' }), keyChip(s.keys.bar), h('span', { text: 'Show it' }), keyChip(s.keys.show), h('span', { class: 'muted small', text: 'Change them in Fyx’s Settings.' })),
        action ? h('div', { class: 'fyx-actions' }, action) : null,
    );
    const overlay = h('div', { class: 'crocs-overlay' }, dialog);
    overlay.addEventListener('click', (event) => event.target === overlay && close());
    document.addEventListener('keydown', onKey, true);
    document.body.append(overlay);
    open = overlay;
    closeButton.focus();
}
