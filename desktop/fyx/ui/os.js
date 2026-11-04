'use strict';

/**
 * FyxOS: what every Fyx screen and widget runs on. Nothing here comes from anywhere else, so how Fyx draws and moves is
 * ours to make right, and stays right whatever is built on it.
 *
 * draw() changes only what changed, so what stays on screen stays: a movement under way, the place in a list, what is
 * being typed. change() carries one screen over into another. What goes away with [data-leave] gets to leave, rather than
 * vanish. How things move (the springs) is in the CSS, as --spring, --snap and --ios.
 */
const FyxOS = (() => {
    const LEAVE_TIME = 170;
    const SIZES = [1.14, 1.07, 1, 0.96, 0.92];
    const SMALLEST = [1, 0.96, 0.92];
    const fitted = new WeakMap();

    /**
     * Words are never cut off. A card's words grow when it has room and shrink a little when it has not; past that, what matters
     * least leaves whole (data-opt, highest first). Says how much it left out.
     */
    function fit(box, most = 1.14) {
        const room = box.parentElement;
        const key = `${room.clientWidth}x${room.clientHeight}:${box.textContent}`;
        const seen = fitted.get(box);
        if (seen?.key === key) {
            return seen.left;
        }
        const optional = [...box.querySelectorAll('[data-opt]')].sort((a, b) => Number(b.dataset.opt) - Number(a.dataset.opt));
        optional.forEach((el) => el.style.removeProperty('display'));
        const fits = () => box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1;
        const tryThese = (sizes) => sizes.some((size) => {
            box.style.zoom = String(size);
            return fits();
        });
        let left = 0;
        if (!tryThese(SIZES.filter((size) => size <= most))) {
            for (const el of optional) {
                el.style.display = 'none';
                left++;
                if (tryThese(SMALLEST)) {
                    break;
                }
            }
        }
        fitted.set(box, { key, left });
        return left;
    }

    const keyOf = (node) => (node.nodeType === 1 ? node.getAttribute('data-key') || node.id || '' : '');
    const sameKind = (a, b) => a.nodeType === b.nodeType && (a.nodeType !== 1 || (a.tagName === b.tagName && keyOf(a) === keyOf(b)));
    const going = (node) => node.nodeType === 1 && node.classList.contains('os-leaving');
    const nextHere = (node) => {
        let at = node;
        while (at && going(at)) {
            at = at.nextSibling;
        }
        return at;
    };

    /** The page's security policy refuses style attributes in what is drawn, so any style here was set by code: it stays. */
    function attributes(from, to) {
        for (const { name } of [...from.attributes]) {
            if (name !== 'style' && !to.hasAttribute(name)) {
                from.removeAttribute(name);
            }
        }
        for (const { name, value } of [...to.attributes]) {
            if (from.getAttribute(name) !== value) {
                from.setAttribute(name, value);
            }
        }
    }

    /** What is in a box is what the person typed, unless they have left it and the page says otherwise. */
    function fields(from, to) {
        const typing = document.activeElement === from;
        if (from.tagName === 'INPUT') {
            if (from.type === 'checkbox' || from.type === 'radio') {
                from.checked = to.hasAttribute('checked');
            } else if (!typing && to.hasAttribute('value')) {
                from.value = to.getAttribute('value');
            }
        } else if (from.tagName === 'TEXTAREA' && !typing) {
            from.value = to.textContent;
        } else if (from.tagName === 'SELECT') {
            const chosen = to.querySelector('option[selected]');
            if (chosen) {
                from.value = chosen.getAttribute('value') ?? chosen.textContent;
            }
        }
    }

    function patch(from, to) {
        if (from.nodeType !== 1) {
            if (from.nodeValue !== to.nodeValue) {
                from.nodeValue = to.nodeValue;
            }
            return;
        }
        attributes(from, to);
        if (from.tagName !== 'TEXTAREA') {
            children(from, to);
        }
        fields(from, to);
    }

    function leave(node) {
        if (node.nodeType === 1 && node.hasAttribute('data-leave') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            node.classList.add('os-leaving');
            setTimeout(() => node.remove(), LEAVE_TIME);
        } else {
            node.remove();
        }
    }

    function children(parent, wanted) {
        const keyed = new Map();
        for (const child of parent.childNodes) {
            if (keyOf(child) && !going(child)) {
                keyed.set(keyOf(child), child);
            }
        }
        let at = nextHere(parent.firstChild);
        for (const want of [...wanted.childNodes]) {
            const key = keyOf(want);
            const candidate = key ? keyed.get(key) : at && !keyOf(at) ? at : null;
            const match = candidate && sameKind(candidate, want) ? candidate : null;
            if (match) {
                keyed.delete(key);
                if (match === at) {
                    at = nextHere(at.nextSibling);
                } else {
                    parent.insertBefore(match, at);
                }
                patch(match, want);
            } else {
                parent.insertBefore(want, at);
            }
        }
        while (at) {
            const next = nextHere(at.nextSibling);
            leave(at);
            at = next;
        }
    }

    function draw(root, html) {
        const made = document.createElement('template');
        made.innerHTML = html;
        children(root, made.content);
    }

    /**
     * One screen into another: drawn at once, so anything that comes next can rely on it, and it comes in on the spring.
     * Done here rather than by the browser's own screen changes, which draw a frame later and can wait on a covered window.
     */
    function change(root, html) {
        draw(root, html);
        // A window not showing yet arrives as a whole.
        if (document.hidden || document.body.classList.contains('snap')) {
            return;
        }
        root.classList.remove('os-in');
        void root.offsetWidth;
        root.classList.add('os-in');
    }

    document.addEventListener('animationend', (e) => {
        if (e.animationName === 'os-in') {
            e.target.classList.remove('os-in');
        }
    }, true);

    return { fit, draw, change };
})();
