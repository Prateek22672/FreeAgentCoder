/**
 * Fyxie on the new-chat page (the owner, 17 Dec: "a pet you can drag and drop"; 19 Dec: "this kind of panda works",
 * then "cute, black and white"; 22 Dec: "the otter baby character
 * replacing the panda"): a baby otter (petArt.ts) sitting on the top edge of the chat box. On a fresh page it
 * lives a little:
 *
 * - its eyes follow the pointer round the panel, and look down at the box while you type;
 * - still most of the time; every few seconds one short move: a blink, a look round, a wave or a hop;
 * - poke it and it squints and shakes its head; three quick pokes and it is dizzy;
 * - pick it up and drop it anywhere: let go in the air and it floats back down under a parachute.
 *
 * Only on the home screen with no task running; it never sits inside the box or over its buttons, and screen readers do
 * not hear it (it says nothing). With reduced motion it sits still, and a drop puts it straight back.
 */

import { OTTER_SVG, PARACHUTE_SVG } from './petArt';

/** How long each move lasts, in ms (the desktop bot's own). */
export const PET_MOVES = { blink: 420, look: 1400, wave: 1300, hop: 720, read: 1300, poke: 650, dizzy: 1500 } as const;
export type PetMove = keyof typeof PET_MOVES;
/** What it does now and then on its own. */
const IDLE: PetMove[] = ['blink', 'blink', 'look', 'wave', 'hop'];
/** Three pokes this close together and it is dizzy. */
const DIZZY_WITHIN = 2_500;

/** Its width, 1em, in pixels; the drawing is 1.06em tall. */
const SIZE = 58;
/** The room above its head that the parachute opens into, in pixels (0.8em in styles.css). */
const CHUTE = Math.round(SIZE * 0.8);
/** The parachute's room and the otter under it. */
const HEIGHT = Math.round(SIZE * 1.86);
/** How fast it floats down under the parachute, in pixels a second. */
const FLOAT_SPEED = 120;

/** The next move: a poke, or dizzy on the third poke within DIZZY_WITHIN; the pokes still counting. */
export function pokeMove(pokes: number[], now: number): { move: PetMove; pokes: number[] } {
    const recent = [...pokes.filter((t) => now - t < DIZZY_WITHIN), now];
    return recent.length >= 3 ? { move: 'dizzy', pokes: [] } : { move: 'poke', pokes: recent };
}

/** Where its eyes look, in em, toward a point `dx`, `dy` pixels away: never off its face. */
export function eyesToward(dx: number, dy: number): [number, number] {
    const far = Math.hypot(dx, dy);
    if (far < 1) {
        return [0, 0];
    }
    const pull = Math.min(1, far / 160);
    return [(dx / far) * pull * 0.05, (dy / far) * pull * 0.035];
}

const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export class Pet {
    readonly el: HTMLElement;
    private readonly inner: HTMLElement;
    private readonly bot: HTMLElement;
    private readonly eyes: SVGGElement;
    /** Where it sits along the box's top edge, from the left, in pixels; undefined: near the right end. */
    private left: number | undefined;
    /** Put somewhere by the person: it stays there. */
    private moved = false;
    /** How high above its seat it is: 0 sitting, negative in the air. */
    private y = 0;
    private shown = false;
    private entered = false;
    private falling = 0;
    private lifeTimer: ReturnType<typeof setTimeout> | undefined;
    private moveTimer: ReturnType<typeof setTimeout> | undefined;
    private readTimer: ReturnType<typeof setTimeout> | undefined;
    private lookFrame = 0;
    private pokes: number[] = [];
    private drag: { id: number; dx: number; dy: number; startX: number; startY: number; moved: boolean; lastX: number; lastT: number } | undefined;

    constructor() {
        this.bot = document.createElement('span');
        this.bot.className = 'pet-bot';
        this.bot.innerHTML = OTTER_SVG;
        this.eyes = this.bot.querySelector<SVGGElement>('.pet-eyes')!;
        const chute = document.createElement('i');
        chute.className = 'pet-chute';
        chute.innerHTML = PARACHUTE_SVG;
        this.inner = document.createElement('div');
        this.inner.className = 'pet-inner';
        this.inner.append(chute, this.bot);
        this.el = document.createElement('div');
        this.el.className = 'pet';
        this.el.hidden = true;
        this.el.setAttribute('aria-hidden', 'true');
        this.el.title = 'Fyxie. Poke me, or drag me anywhere.';
        this.el.style.setProperty('--pet', `${SIZE}px`);
        this.el.append(this.inner);
        this.bot.addEventListener('pointerdown', (event) => this.pick(event));
        this.bot.addEventListener('pointermove', (event) => this.move(event));
        this.bot.addEventListener('pointerup', (event) => this.release(event));
        this.bot.addEventListener('pointercancel', (event) => this.release(event));
        window.addEventListener('resize', () => this.shown && this.place());
        // Its eyes follow the pointer round the panel, once a frame at most.
        document.addEventListener('pointermove', (event) => this.watch(event.clientX, event.clientY), { passive: true });
        document.addEventListener('pointerleave', () => this.watch());
        document.addEventListener('visibilitychange', () => this.live());
    }

    /** On the home screen with no task: there; anywhere else: away. The first time a sitting, it floats in. */
    show(on: boolean): void {
        if (on === this.shown) {
            return;
        }
        this.shown = on;
        this.el.hidden = !on;
        if (!on) {
            cancelAnimationFrame(this.falling);
            clearTimeout(this.lifeTimer);
            this.drag = undefined;
            this.y = 0;
            this.el.classList.remove('held', 'floating');
            return;
        }
        this.place();
        this.live();
        if (!this.entered) {
            this.entered = true;
            if (!still()) {
                // Floats in from above the box, as if it has just arrived.
                this.y = -Math.min(120, Math.max(60, this.room() - 20));
                this.draw();
                this.fall();
            }
        }
    }

    /** Someone is typing in the box: it looks down at the words for a moment. */
    reading(): void {
        if (!this.shown || this.y < 0 || still()) {
            return;
        }
        this.el.classList.add('reading');
        clearTimeout(this.readTimer);
        this.readTimer = setTimeout(() => this.el.classList.remove('reading'), PET_MOVES.read);
    }

    /** The space above its seat, inside the panel. */
    private room(): number {
        return this.el.parentElement?.getBoundingClientRect().top ?? 0;
    }

    /** Kept on the box's edge whatever its width: near the right end until moved. */
    private place(): void {
        const most = Math.max(0, (this.el.parentElement?.clientWidth ?? 0) - SIZE - 10);
        // The first-run list has its "Show me" buttons on the right: it sits on the left while that is there.
        const seat = this.moved ? this.left : document.querySelector('.first-run') ? 10 : undefined;
        this.left = Math.min(Math.max(10, seat ?? most - 24), most);
        this.draw();
    }

    /** The page behind it was drawn again: its seat may be on the other side now. */
    settle(): void {
        if (this.shown && !this.drag) {
            this.place();
        }
    }

    private draw(): void {
        this.el.style.left = `${this.left ?? 0}px`;
        this.el.style.transform = `translateY(${this.y}px)`;
    }

    /** Eyes toward the pointer, or straight ahead when it has gone. */
    private watch(x?: number, y?: number): void {
        if (!this.shown || still() || this.lookFrame) {
            return;
        }
        this.lookFrame = requestAnimationFrame(() => {
            this.lookFrame = 0;
            if (x === undefined || y === undefined || this.drag?.moved) {
                this.eyes.style.translate = '';
                return;
            }
            const box = this.eyes.getBoundingClientRect();
            const [ex, ey] = eyesToward(x - (box.left + box.width / 2), y - (box.top + box.height / 2));
            // In the drawing's units (100 to an em), and less of it: its eyes must stay inside their black patches.
            this.eyes.style.translate = `${(ex * 60).toFixed(1)}px ${(ey * 60).toFixed(1)}px`;
        });
    }

    /** One short move, then still again. */
    private act(move: PetMove): void {
        clearTimeout(this.moveTimer);
        for (const name of Object.keys(PET_MOVES)) {
            this.el.classList.remove(`m-${name}`);
        }
        void this.el.offsetWidth;
        this.el.classList.add(`m-${move}`);
        this.moveTimer = setTimeout(() => this.el.classList.remove(`m-${move}`), PET_MOVES[move]);
    }

    /** Every few seconds, one small move of its own: only while it can be seen, and never with reduced motion. */
    private live(): void {
        clearTimeout(this.lifeTimer);
        if (!this.shown || still() || document.visibilityState !== 'visible') {
            return;
        }
        this.lifeTimer = setTimeout(() => {
            if (!this.drag && this.y === 0) {
                this.act(IDLE[Math.floor(Math.random() * IDLE.length)] ?? 'blink');
            }
            this.live();
        }, 4_500 + Math.random() * 4_500);
    }

    private pick(event: PointerEvent): void {
        if (event.button !== 0) {
            return;
        }
        event.preventDefault();
        cancelAnimationFrame(this.falling);
        this.el.classList.remove('floating');
        const box = this.el.getBoundingClientRect();
        this.drag = { id: event.pointerId, dx: event.clientX - box.left, dy: event.clientY - box.top, startX: event.clientX, startY: event.clientY, moved: false, lastX: event.clientX, lastT: performance.now() };
        try {
            this.bot.setPointerCapture(event.pointerId);
        } catch {
            // The pointer is already gone: it is followed while over the pet only.
        }
    }

    private move(event: PointerEvent): void {
        const drag = this.drag;
        if (!drag || drag.id !== event.pointerId) {
            return;
        }
        if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) {
            return;
        }
        drag.moved = true;
        this.moved = true;
        this.el.classList.add('held');
        const shell = this.el.parentElement?.getBoundingClientRect();
        if (!shell) {
            return;
        }
        const seatTop = shell.top - HEIGHT;
        this.left = Math.min(Math.max(0, event.clientX - drag.dx - shell.left), Math.max(0, shell.width - SIZE));
        // Anywhere in the panel above the box; never into it.
        this.y = Math.min(0, Math.max(-seatTop - CHUTE, event.clientY - drag.dy - seatTop));
        // It dangles a little the way it is swung.
        const now = performance.now();
        const speed = (event.clientX - drag.lastX) / Math.max(1, now - drag.lastT);
        drag.lastX = event.clientX;
        drag.lastT = now;
        this.inner.style.setProperty('--tilt', `${Math.max(-16, Math.min(16, -speed * 14))}deg`);
        this.draw();
    }

    private release(event: PointerEvent): void {
        const drag = this.drag;
        if (!drag || drag.id !== event.pointerId) {
            return;
        }
        this.drag = undefined;
        this.el.classList.remove('held');
        this.inner.style.removeProperty('--tilt');
        if (!drag.moved) {
            this.poke();
            return;
        }
        if (this.y < -2) {
            this.fall();
        }
    }

    /** A poke: it squints and shakes its head; the third quick one makes it dizzy. */
    private poke(): void {
        if (still()) {
            return;
        }
        const next = pokeMove(this.pokes, Date.now());
        this.pokes = next.pokes;
        this.act(next.move);
    }

    /** Back down to its seat under the parachute, slowly, swaying a little; at once with reduced motion. */
    private fall(): void {
        cancelAnimationFrame(this.falling);
        if (still()) {
            this.y = 0;
            this.draw();
            return;
        }
        const from = this.y;
        const ms = Math.min(2_600, Math.max(600, (Math.abs(from) / FLOAT_SPEED) * 1000));
        const start = performance.now();
        this.el.classList.add('floating');
        const step = () => {
            // Its own clock, not the frame's: the two can differ, and the fall must end on time.
            const t = Math.min(1, (performance.now() - start) / ms);
            // Eased at both ends: the parachute catches the air, then it settles.
            this.y = from * (0.5 + Math.cos(Math.PI * t) / 2);
            this.draw();
            if (t < 1) {
                this.falling = requestAnimationFrame(step);
                return;
            }
            this.y = 0;
            this.draw();
            this.el.classList.remove('floating');
            this.act('hop');
        };
        this.falling = requestAnimationFrame(step);
    }
}
