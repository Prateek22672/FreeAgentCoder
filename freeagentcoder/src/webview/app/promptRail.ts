import { h } from './dom';
import { icon } from './icons';
import { currentPrompt, promptLabel } from './promptMarks';

/**
 * The person's own messages, one mark each on the right edge of the chat: hover to see what was asked, click to go
 * there. A long chat meant scrolling up and searching for an earlier request; like the marks beside a chat in ChatGPT,
 * each is a click away. It shows once there are two requests and the chat is longer than two screens, and a button
 * at its foot goes back to the latest when the view is far from it.
 */
export class PromptRail {
    readonly el = h('nav', { class: 'prompt-rail', hidden: true, attrs: { 'aria-label': 'Your messages' } });
    private readonly marks = h('div', { class: 'prompt-marks' });
    /** One card for the hovered mark, on the rail itself: inside the scrolling list of marks it was cut off. */
    private readonly tip = h('span', { class: 'prompt-tip', attrs: { role: 'tooltip' } });
    private readonly latest = h('button', { class: 'prompt-latest', hidden: true, attrs: { type: 'button', title: 'Go to the latest', 'aria-label': 'Go to the latest' } }, icon('chevronDown'));
    private prompts: HTMLElement[] = [];
    private frame = 0;

    constructor(
        private readonly scroller: HTMLElement,
        private readonly list: HTMLElement,
    ) {
        this.el.append(this.marks, this.latest, this.tip);
        this.latest.addEventListener('click', () => scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' }));
        scroller.addEventListener('scroll', () => this.soon(), { passive: true });
        let rebuild = 0;
        new MutationObserver(() => {
            clearTimeout(rebuild);
            rebuild = window.setTimeout(() => this.rebuild(), 120);
        }).observe(list, { childList: true, subtree: true });
        new ResizeObserver(() => this.soon()).observe(scroller);
    }

    private soon(): void {
        cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame(() => this.update());
    }

    /** One mark per message, in order, each saying what it asked. */
    private rebuild(): void {
        this.prompts = [...this.list.querySelectorAll<HTMLElement>('.user-msg')];
        this.marks.replaceChildren(
            ...this.prompts.map((bubble, i) => {
                const text = promptLabel(bubble.querySelector('.user-text')?.textContent ?? '');
                const mark = h('button', { class: 'prompt-mark', attrs: { type: 'button', 'aria-label': `Go to your message ${i + 1}: ${text}` } });
                mark.addEventListener('click', () => this.go(bubble));
                const show = () => this.showTip(mark, text);
                const hide = () => this.tip.classList.remove('shown');
                mark.addEventListener('mouseenter', show);
                mark.addEventListener('focus', show);
                mark.addEventListener('mouseleave', hide);
                mark.addEventListener('blur', hide);
                return mark;
            }),
        );
        this.update();
    }

    private showTip(mark: HTMLElement, text: string): void {
        this.tip.textContent = text;
        this.tip.style.top = `${mark.getBoundingClientRect().top - this.el.getBoundingClientRect().top + mark.offsetHeight / 2}px`;
        this.tip.classList.add('shown');
    }

    private go(bubble: HTMLElement): void {
        const top = bubble.getBoundingClientRect().top - this.scroller.getBoundingClientRect().top + this.scroller.scrollTop - 12;
        this.scroller.scrollTo({ top, behavior: 'smooth' });
        bubble.classList.remove('flash');
        void bubble.offsetWidth;
        bubble.classList.add('flash');
    }

    private update(): void {
        const { scrollTop, clientHeight, scrollHeight } = this.scroller;
        this.el.hidden = this.prompts.length < 2 || scrollHeight < clientHeight * 2;
        this.latest.hidden = scrollHeight - scrollTop - clientHeight < clientHeight;
        if (this.el.hidden) {return;}
        const base = this.scroller.getBoundingClientRect().top - scrollTop;
        const tops = this.prompts.map((bubble) => bubble.getBoundingClientRect().top - base);
        const current = currentPrompt(tops, scrollTop, clientHeight);
        [...this.marks.children].forEach((mark, i) => mark.classList.toggle('current', i === current));
    }
}
