/**
 * Bit, FreeAgentCoder's pixel pet (the owner, 17 Dec: "a pet you can drag and drop on the new-chat screen"). It sits on
 * the top edge of the chat box on a fresh page, blinks and looks about now and then, and can be picked up and dropped
 * anywhere in the panel: let go in the air and it floats back down under its umbrella. A click makes it hop.
 *
 * Our own character, in the brand's coral and cream: a little robot with a screen for a face and an antenna. Only on the
 * home screen with no task running; it never sits inside the box or over its buttons, and it is hidden from screen
 * readers (it says nothing). With reduced motion it just sits there, and a drop puts it straight back.
 */

/** One letter a pixel: c coral, s deep coral, k cream, d dark, . nothing. Every row of a picture is as wide. */
export const PET_ART = {
    body: [
        '......kk......',
        '......cc......',
        '..cccccccccc..',
        '.cccccccccccc.',
        '.cckkkkkkkkcc.',
        '.cckkkkkkkkcc.',
        'scckkkkkkkkccs',
        'scckkkkkkkkccs',
        '.cccccccccccc.',
        '..cccccccccc..',
    ],
    /** Drawn over the face, so they can blink and look about. */
    eyes: ['..............', '..............', '..............', '..............', '..............', '....dd..dd....', '....dd..dd....'],
    legs: ['...cc....cc...', '...ss....ss...'],
    /** Coral and cream panels, its handle down to the antenna. */
    umbrella: [
        '......kk......',
        '....cckkcc....',
        '..kkcckkcckk..',
        '.ckkcckkcckkc.',
        'cckkcckkcckkcc',
        '......ss......',
        '......ss......',
        '......ss......',
    ],
};

const FILL: Record<string, string> = { c: '#d97757', s: '#b4552f', k: '#f3e9dc', d: '#1f1c1a' };
/** Screen pixels to one of its pixels. */
const PX = 3;
const WIDE = 14;
const UMBRELLA_ROWS = PET_ART.umbrella.length;
const BODY_ROWS = PET_ART.body.length + PET_ART.legs.length;
/** How fast it floats down under the umbrella, in pixels a second. */
const FLOAT_SPEED = 120;

const SVG = 'http://www.w3.org/2000/svg';

function picture(rows: string[], top: number, className: string): SVGGElement {
    const group = document.createElementNS(SVG, 'g');
    group.setAttribute('class', className);
    rows.forEach((row, y) =>
        [...row].forEach((ch, x) => {
            const fill = FILL[ch];
            if (!fill) {
                return;
            }
            const rect = document.createElementNS(SVG, 'rect');
            rect.setAttribute('x', String(x));
            rect.setAttribute('y', String(top + y));
            // A hair over one pixel, so no seams show between them at any zoom.
            rect.setAttribute('width', '1.04');
            rect.setAttribute('height', '1.04');
            rect.setAttribute('fill', fill);
            group.append(rect);
        }),
    );
    return group;
}

const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export class Pet {
    readonly el: HTMLElement;
    private readonly inner: HTMLElement;
    /** Where it sits along the box's top edge, from the left, in pixels; undefined: near the right end. */
    private left: number | undefined;
    /** How high above its seat it is: 0 sitting, negative in the air. */
    private y = 0;
    private shown = false;
    private entered = false;
    private falling = 0;
    private blinkTimer: ReturnType<typeof setTimeout> | undefined;
    private drag: { id: number; dx: number; dy: number; startX: number; startY: number; moved: boolean; lastX: number; lastT: number } | undefined;

    constructor() {
        const svg = document.createElementNS(SVG, 'svg');
        svg.setAttribute('viewBox', `0 0 ${WIDE} ${UMBRELLA_ROWS + BODY_ROWS}`);
        svg.setAttribute('width', String(WIDE * PX));
        svg.setAttribute('height', String((UMBRELLA_ROWS + BODY_ROWS) * PX));
        svg.setAttribute('shape-rendering', 'crispEdges');
        svg.setAttribute('aria-hidden', 'true');
        const legs = picture(PET_ART.legs, UMBRELLA_ROWS + PET_ART.body.length, 'pet-legs');
        svg.append(picture(PET_ART.umbrella, 0, 'pet-umbrella'), picture(PET_ART.body, UMBRELLA_ROWS, 'pet-body'), picture(PET_ART.eyes, UMBRELLA_ROWS, 'pet-eyes'), legs);
        this.inner = document.createElement('div');
        this.inner.className = 'pet-inner';
        this.inner.append(svg as unknown as HTMLElement);
        this.el = document.createElement('div');
        this.el.className = 'pet';
        this.el.hidden = true;
        this.el.setAttribute('aria-hidden', 'true');
        this.el.title = 'Bit. Drag me anywhere.';
        this.el.append(this.inner);
        this.el.addEventListener('pointerdown', (event) => this.pick(event));
        this.el.addEventListener('pointermove', (event) => this.move(event));
        this.el.addEventListener('pointerup', (event) => this.release(event));
        this.el.addEventListener('pointercancel', (event) => this.release(event));
        window.addEventListener('resize', () => this.place());
    }

    /** On the home screen with no task: there; anywhere else: away. The first time a sitting, it floats in. */
    show(on: boolean): void {
        if (on === this.shown) {
            return;
        }
        this.shown = on;
        this.el.hidden = !on;
        clearTimeout(this.blinkTimer);
        if (!on) {
            cancelAnimationFrame(this.falling);
            this.drag = undefined;
            this.y = 0;
            this.el.classList.remove('held', 'floating');
            return;
        }
        this.place();
        this.blinkSoon();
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

    /** The space above its seat, inside the panel. */
    private room(): number {
        const shell = this.el.parentElement?.getBoundingClientRect();
        return shell ? shell.top : 0;
    }

    private width(): number {
        return this.el.parentElement?.clientWidth ?? 0;
    }

    /** Kept on the box's edge whatever its width: near the right end until moved. */
    private place(): void {
        const most = Math.max(0, this.width() - WIDE * PX - 10);
        this.left = Math.min(Math.max(10, this.left ?? most - 24), most);
        this.draw();
    }

    private draw(): void {
        this.el.style.left = `${this.left ?? 0}px`;
        this.el.style.transform = `translateY(${this.y}px)`;
    }

    private pick(event: PointerEvent): void {
        if (event.button !== 0) {
            return;
        }
        event.preventDefault();
        cancelAnimationFrame(this.falling);
        this.el.classList.remove('floating', 'hop');
        const box = this.el.getBoundingClientRect();
        this.drag = { id: event.pointerId, dx: event.clientX - box.left, dy: event.clientY - box.top, startX: event.clientX, startY: event.clientY, moved: false, lastX: event.clientX, lastT: performance.now() };
        try {
            this.el.setPointerCapture(event.pointerId);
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
        this.el.classList.add('held');
        const shell = this.el.parentElement?.getBoundingClientRect();
        if (!shell) {
            return;
        }
        const seatTop = shell.top - (UMBRELLA_ROWS + BODY_ROWS) * PX;
        this.left = Math.min(Math.max(0, event.clientX - drag.dx - shell.left), Math.max(0, shell.width - WIDE * PX));
        // Anywhere in the panel above the box; never into it.
        this.y = Math.min(0, Math.max(-seatTop - UMBRELLA_ROWS * PX, event.clientY - drag.dy - seatTop));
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
            this.hop();
            return;
        }
        if (this.y < -2) {
            this.fall();
        }
    }

    /** A little jump where it sits. */
    private hop(): void {
        if (still() || this.y < 0) {
            return;
        }
        this.el.classList.remove('hop');
        void this.el.offsetWidth;
        this.el.classList.add('hop');
    }

    /** Back down to its seat under the umbrella, slowly, swaying a little; at once with reduced motion. */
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
            // Eased at both ends: the umbrella catches the air, then it settles.
            this.y = from * (0.5 + Math.cos(Math.PI * t) / 2);
            this.draw();
            if (t < 1) {
                this.falling = requestAnimationFrame(step);
                return;
            }
            this.y = 0;
            this.draw();
            this.el.classList.remove('floating');
            this.el.classList.remove('land');
            void this.el.offsetWidth;
            this.el.classList.add('land');
        };
        this.falling = requestAnimationFrame(step);
    }

    /** Now and then a blink, and sometimes a look to one side. */
    private blinkSoon(): void {
        clearTimeout(this.blinkTimer);
        if (still()) {
            return;
        }
        this.blinkTimer = setTimeout(
            () => {
                const look = Math.random();
                this.el.classList.remove('blink', 'look-left', 'look-right');
                void this.el.offsetWidth;
                this.el.classList.add(look < 0.2 ? 'look-left' : look < 0.4 ? 'look-right' : 'blink');
                this.blinkSoon();
            },
            2_800 + Math.random() * 4_000,
        );
    }
}
