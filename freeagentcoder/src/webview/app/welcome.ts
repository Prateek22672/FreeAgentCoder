import type { ToWebview } from '../../shared/protocol';
import { compactNumber } from '../../shared/format';
import { crocsLink } from './crocs';
import { button, h, send } from './dom';
import { icon } from './icons';

/**
 * The welcome popup: on a fresh install and once after a release with news.
 * It shows what is new, a one-time token bonus (a gift, never tied to the
 * sharing choice), and the choice to share what the agent learns:
 * "OK, start using the agent" shares, "Close" (or Esc) does not.
 */

type Welcome = Extract<ToWebview, { type: 'welcome' }>;

/** What a first-time user is told it does: three lines, no more. After an update, the release's own news comes instead. */
const START = [
    'Builds full-stack apps with sign-in and a database, and proves they work before it says done',
    'Plans, edits, runs and tests your code, and changes Word, PowerPoint and PDF files',
    'Free: a daily trial on our keys, or no cap at all with your own free keys',
];

let open: HTMLElement | undefined;
let bonusRow: HTMLElement | undefined;

export function openWelcome(data: Welcome, onDone: (share: boolean) => void): void {
    if (open) {
        return;
    }
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    const sharingOn = data.sharing === 'on';
    const blocked = data.sharing === 'blocked';
    const finish = (share: boolean) => {
        overlay.remove();
        open = undefined;
        bonusRow = undefined;
        document.removeEventListener('keydown', onKey, true);
        // Someone already sharing keeps sharing whichever button they press.
        const choice = sharingOn ? true : share;
        send({ type: 'welcomeChoice', share: choice });
        onDone(choice);
        returnFocus?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            finish(false);
        } else if (event.key === 'Tab') {
            const focusable = [...dialog.querySelectorAll<HTMLElement>('button, a[href]')].filter((el) => !el.hasAttribute('disabled'));
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
            }
        }
    };

    bonusRow = renderBonus(data.bonus);
    const see = h('button', { class: 'link-button', attrs: { type: 'button' }, text: 'See exactly what is sent' });
    see.addEventListener('click', () => send({ type: 'showShared' }));
    const close = h('button', { class: 'link-button welcome-close', attrs: { type: 'button' }, text: 'Close' });
    close.addEventListener('click', () => finish(false));
    const primary = button(sharingOn || blocked ? 'Continue' : 'OK, start using the agent', 'primary', () => finish(true), 'check');
    // After an update: the release's headline, then its few points and the way to all of it. Else what it does.
    const [lead, ...points] = data.update ? data.news : [];
    const news = data.update ? points : START;
    const allNews = h('button', { class: 'link-button', attrs: { type: 'button' }, text: 'See everything new' });
    allNews.addEventListener('click', () => send({ type: 'openChangelog' }));

    const dialog = h(
        'div',
        { class: 'crocs-dialog welcome-dialog', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'welcome-title' } },
        h(
            'div',
            { class: 'crocs-head' },
            h('span', { class: 'crocs-badge welcome-mark' }, icon('mark')),
            h(
                'div',
                {},
                h('h2', { attrs: { id: 'welcome-title' }, text: data.update ? `What’s new in ${data.version}` : 'Welcome to FreeAgentCoder' }),
                h('div', {
                    class: 'crocs-sub',
                    text: data.update ? 'Thanks for building with us. Your keys, chats and settings are kept.' : 'Glad to have you here. Your coding agent in VS Code, on free AI models.',
                }),
            ),
        ),
        // The way on first, so nobody hunts for it: the choice it makes (sharing) stays right beside the button, so OK
        // is never pressed without seeing what it says yes to. What is new, the bonus and the details come after.
        h(
            'div',
            { class: 'welcome-act' },
            blocked
                ? null
                : sharingOn
                  ? h('p', { class: 'welcome-shared' }, icon('check'), 'You share what it learns, so it improves for everyone. Thank you!')
                  : h(
                        'section',
                        { class: 'welcome-share' },
                        h('p', { text: 'Share what it learns from your corrections, so it gets better for everyone? Never your code, files or prompts.' }),
                        h('p', { class: 'muted small' }, see),
                    ),
            h('div', { class: 'share-actions' }, primary, sharingOn || blocked ? null : close),
            sharingOn || blocked ? null : h('p', { class: 'muted small welcome-consent', text: 'Sharing starts only if you choose OK.' }),
        ),
        lead ? h('p', { class: 'welcome-lead', text: lead }) : null,
        news.length ? h('ul', { class: 'welcome-news' }, ...news.map((line) => h('li', {}, icon('check'), h('span', { text: line })))) : null,
        lead ? h('p', { class: 'welcome-all' }, allNews) : null,
        bonusRow,
        h('p', { class: 'muted small welcome-foot' }, crocsLink('How CROCS Security protects you')),
    );
    const overlay = h('div', { class: 'crocs-overlay' }, dialog);
    document.body.append(overlay);
    open = overlay;
    document.addEventListener('keydown', onKey, true);
    primary.focus();
}

function renderBonus(bonus: Welcome['bonus']): HTMLElement | undefined {
    if (!bonus.offered && !bonus.left) {
        return undefined;
    }
    // A quiet line, not a promotion: no gift, no loud button. One choice in the dialog is the main one, and it is not this.
    const row = h('div', { class: 'welcome-bonus' });
    const paint = (state: { claimed: boolean; left: number; error?: string }) => {
        const amount = compactNumber(state.claimed ? state.left : bonus.offered);
        row.replaceChildren(
            h(
                'div',
                { class: 'welcome-bonus-text' },
                h('strong', { text: state.claimed ? `${amount} bonus tokens added` : `${amount} bonus tokens` }),
                h('span', {
                    class: 'muted',
                    text: state.error ?? 'A one-time extra, used only after the daily trial or your own keys run out.',
                }),
            ),
            state.claimed
                ? h('span', { class: 'welcome-claimed' }, icon('check'), 'Added')
                : button('Claim', 'secondary small', () => {
                      claim.disabled = true;
                      send({ type: 'claimBonus' });
                  }),
        );
        const claim = row.querySelector('button') as HTMLButtonElement;
    };
    paint({ claimed: bonus.claimed && bonus.left > 0, left: bonus.left });
    (row as HTMLElement & { paint?: typeof paint }).paint = paint;
    return row;
}

/** The answer to a claim, from the extension. */
export function bonusClaimed(result: Extract<ToWebview, { type: 'bonus' }>): void {
    const paint = (bonusRow as (HTMLElement & { paint?: (s: { claimed: boolean; left: number; error?: string }) => void }) | undefined)?.paint;
    if (!paint) {
        return;
    }
    paint(result.ok ? { claimed: true, left: result.tokens } : { claimed: false, left: 0, error: result.reason ?? 'The bonus could not be claimed right now.' });
}
