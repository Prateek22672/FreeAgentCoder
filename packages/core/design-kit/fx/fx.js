/*
 * fx: FreeAgentCoder's motion kit. No dependencies, works in any page or framework (React, Vue, Svelte, plain HTML).
 * Load it once, after the page's own styles:  import "./fx/fx.css"; import "./fx/fx.js";
 *
 * On an element (any mix, space separated):
 *   data-fx="reveal"    rises in out of a soft blur the first time it scrolls into view
 *   data-fx="stagger"   its children reveal one after another
 *   data-fx="tilt"      leans toward the pointer (cards, screenshots)
 *   data-fx="glow"      a soft light follows the pointer across it (cards, buttons)
 *   data-fx="magnetic"  drifts a little toward the pointer (buttons)
 *   data-fx="float"     bobs gently (decorative chips and badges)
 *   data-fx="count"     counts up to its number when it appears ("12,400+")
 *   data-fx="glass"     frosted glass surface
 * On <html>:
 *   data-fx-auto        below the first screen, every heading, paragraph, image and card in <main> reveals as it comes
 *                       into view (the first screen shows at once, and parts that animate in by themselves keep their own)
 *   data-fx-smooth      smooth, eased wheel scrolling
 *   data-fx-orbs        soft animated light orbs behind the page (colours: --fx-orb-1..4)
 *   data-fx-progress    a thin reading-progress line at the top
 *
 * Safe by design: nothing is hidden until this script runs, so a page whose script fails still shows everything;
 * revealed elements get their own styles back as soon as they have appeared; with reduced motion nothing moves.
 */
(() => {
    if (typeof window === 'undefined' || window.__fx) return;
    window.__fx = true;

    const root = document.documentElement;
    const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const names = (el) => (el.getAttribute && el.getAttribute('data-fx') ? el.getAttribute('data-fx').split(/\s+/) : []);
    const has = (el, name) => names(el).includes(name);
    const ms = (name, fallback) => {
        const value = parseFloat(getComputedStyle(root).getPropertyValue(name));
        return Number.isFinite(value) ? value * (getComputedStyle(root).getPropertyValue(name).trim().endsWith('ms') ? 1 : 1000) : fallback;
    };

    /* ---------------------------------------------------------------- reveal */
    const pending = new Set();
    const seen = new WeakSet();
    const AUTO = 'h1,h2,h3,h4,p,li,img,picture,video,svg,blockquote,figure,form,table,pre,[class*="card"],[class*="Card"]';
    const SKIP = 'nav,header,footer,[data-fx-skip],dialog,[role="dialog"],[aria-modal="true"]';

    function ownReveal(el) {
        // The page already animates this one in (its own reveal, AOS, animate.css...): leave it alone.
        const cls = typeof el.className === 'string' ? el.className : '';
        return /\breveal\b|\baos-|\banimate__|\bmotion-/.test(cls) || el.hasAttribute('data-aos');
    }

    function track(el, delay) {
        if (seen.has(el) || still()) return;
        seen.add(el);
        if (delay) el.style.setProperty('--fx-delay', `${delay}ms`);
        el.classList.add('fx-wait');
        pending.add(el);
    }

    function trackedAncestor(el) {
        for (let up = el.parentElement; up; up = up.parentElement) {
            if (pending.has(up) || up.classList.contains('fx-go')) return true;
            if (up.hasAttribute('data-fx') && (has(up, 'reveal') || has(up, 'stagger'))) return true;
        }
        return false;
    }

    // What the page animates in by itself (a hero's own fade-up): left to it, so it is never animated twice.
    function animatesItself(el) {
        for (let node = el, i = 0; node && node !== document.body && i < 3; node = node.parentElement, i++) {
            const name = getComputedStyle(node).animationName;
            if (name && name !== 'none' && !/^fx-/.test(name)) return true;
        }
        return false;
    }
    // On screen at the top of a page (on load, or after a route change scrolls to the top): shown at once, never held back.
    const firstScreen = (el) => window.scrollY < 4 && el.getBoundingClientRect().top < window.innerHeight * 0.85;

    function scan(scope) {
        if (!scope.querySelectorAll) return;
        const explicit = [...(scope.matches?.('[data-fx]') ? [scope] : []), ...scope.querySelectorAll('[data-fx]')];
        for (const el of explicit) {
            // What the page already reveals by itself is left to it here too: 7books' cards had their own Reveal and a
            // stagger around them, so they waited on two animations (20 Dec).
            if (has(el, 'reveal') && !ownReveal(el)) track(el);
            if (has(el, 'stagger')) [...el.children].forEach((child, i) => ownReveal(child) || track(child, Math.min(i * 90, 720)));
            if (has(el, 'count')) counters.add(el);
        }
        if (!root.hasAttribute('data-fx-auto')) return;
        const main = document.querySelector('main') || document.body;
        if (!main.contains(scope) && !scope.contains(main)) return;
        const within = main.contains(scope) ? scope : main;
        const candidates = [...(within.matches?.(AUTO) ? [within] : []), ...within.querySelectorAll(AUTO)];
        for (const el of candidates) {
            if (!main.contains(el) || el.closest(SKIP) || ownReveal(el) || el.closest('.reveal,[data-aos]')) continue;
            if (trackedAncestor(el)) continue;
            const pos = getComputedStyle(el).position;
            if (pos === 'fixed' || pos === 'sticky' || firstScreen(el) || animatesItself(el)) continue;
            track(el);
        }
    }

    let sweepFrame = 0;
    function sweep() {
        sweepFrame = 0;
        if (!pending.size) return;
        const line = window.innerHeight * 0.92;
        const batch = [];
        for (const el of pending) {
            if (!el.isConnected) {
                pending.delete(el);
                continue;
            }
            // In view, or already scrolled past (a fast jump never sees it "in view"): it appears.
            if (el.getBoundingClientRect().top < line) batch.push(el);
        }
        batch.forEach((el, i) => {
            pending.delete(el);
            if (!el.style.getPropertyValue('--fx-delay')) el.style.setProperty('--fx-delay', `${Math.min(i * 70, 490)}ms`);
            el.classList.add('fx-go');
            // Next frame, so the hidden state is painted first and the change animates. A timer as well: where no frames
            // come (a tab opened in the background, a headless page check), it still appears. 20 Dec: 7books' page check
            // found 40% of its text held hidden, and the agent turned the site's own reveal off trying to fix it.
            const show = () => el.classList.remove('fx-wait');
            requestAnimationFrame(() => requestAnimationFrame(show));
            setTimeout(show, 80);
            const delay = parseFloat(el.style.getPropertyValue('--fx-delay')) || 0;
            setTimeout(() => {
                el.classList.remove('fx-go');
                el.style.removeProperty('--fx-delay');
            }, delay + ms('--fx-dur', 900) + 120);
            if (counters.has(el)) count(el, delay);
        });
        for (const el of counters) if (!pending.has(el) && !el.classList.contains('fx-wait') && el.getBoundingClientRect().top < line) count(el, 0);
    }
    const soon = () => sweepFrame || (sweepFrame = requestAnimationFrame(sweep));

    /* ----------------------------------------------------------------- count */
    const counters = new Set();
    function count(el, delay) {
        counters.delete(el);
        const text = el.textContent || '';
        const match = /(\d[\d,.]*)/.exec(text);
        if (!match || still()) return;
        const target = parseFloat(match[1].replace(/,/g, ''));
        if (!Number.isFinite(target)) return;
        const decimals = (match[1].split('.')[1] || '').length;
        const grouped = match[1].includes(',');
        const format = (n) => {
            const fixed = n.toFixed(decimals);
            return grouped ? Number(fixed).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : fixed;
        };
        const node = [...el.childNodes].find((n) => n.nodeType === 3 && n.nodeValue.includes(match[1]));
        if (!node) return;
        const before = node.nodeValue;
        const start = performance.now() + delay;
        const span = 1400;
        let last = before;
        const step = (now) => {
            if (node.nodeValue !== last) return; // the page changed it: stop
            const t = Math.min(1, Math.max(0, (now - start) / span));
            last = t >= 1 ? before : before.replace(match[1], format(target * (1 - Math.pow(1 - t, 3))));
            node.nodeValue = last;
            if (t < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    /* --------------------------------------------------- smooth wheel scroll */
    function canScroll(el, dy) {
        for (let node = el; node && node !== document.body && node !== root; node = node.parentElement) {
            if (node.hasAttribute?.('data-fx-noscroll')) return true;
            const style = getComputedStyle(node);
            if (!/(auto|scroll|overlay)/.test(style.overflowY) || node.scrollHeight <= node.clientHeight + 1) continue;
            if (dy > 0 ? node.scrollTop + node.clientHeight < node.scrollHeight - 1 : node.scrollTop > 0) return true;
        }
        return false;
    }
    let target = 0;
    let current = 0;
    let gliding = false;
    let lastTime = 0;
    let placed = -1;
    function glide(now) {
        if (!gliding) return;
        // Something else moved the page (a link to a section, the router, a script): it wins, and the glide stops there.
        if (placed >= 0 && Math.abs(window.scrollY - placed) > 2) {
            gliding = false;
            return;
        }
        const dt = Math.min(64, now - (lastTime || now - 16));
        lastTime = now;
        // About the same feel at 60 or 144 frames a second.
        current += (target - current) * (1 - Math.pow(1 - 0.12, dt / 16.7));
        if (Math.abs(target - current) < 0.5) current = target;
        window.scrollTo({ top: current, behavior: 'instant' });
        placed = window.scrollY;
        if (current !== target && gliding) requestAnimationFrame(glide);
        else gliding = false;
    }
    function onWheel(event) {
        if (!root.hasAttribute('data-fx-smooth') || still() || !finePointer()) return;
        if (event.ctrlKey || event.defaultPrevented || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
        if (getComputedStyle(document.body).overflowY === 'hidden' || getComputedStyle(root).overflowY === 'hidden') return;
        if (canScroll(event.target, event.deltaY)) return;
        const max = root.scrollHeight - window.innerHeight;
        if (max <= 0) return;
        event.preventDefault();
        const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * window.innerHeight : event.deltaY;
        if (!gliding) {
            target = current = window.scrollY;
            lastTime = 0;
            placed = -1;
        }
        target = Math.max(0, Math.min(max, target + delta));
        if (!gliding) {
            gliding = true;
            requestAnimationFrame(glide);
        }
    }
    const stopGlide = () => {
        gliding = false;
    };

    /* --------------------------------------------------- orbs and progress */
    // The values that change on every scroll or pointer frame are set on the orbs and the line themselves, never on <html>:
    // a variable set there is inherited by every element, and each frame would restyle the whole page.
    let orbsEl = null;
    let barEl = null;
    function decorate() {
        orbsEl = document.querySelector('.fx-orbs');
        barEl = document.querySelector('.fx-progress');
        if (root.hasAttribute('data-fx-orbs') && !document.querySelector('.fx-orbs')) {
            const orbs = document.createElement('div');
            orbs.className = 'fx-orbs';
            orbs.setAttribute('aria-hidden', 'true');
            orbs.innerHTML = '<i></i><i></i><i></i><i></i><b></b>';
            document.body.prepend(orbs);
            orbsEl = orbs;
        }
        if (root.hasAttribute('data-fx-progress') && !document.querySelector('.fx-progress')) {
            const bar = document.createElement('div');
            bar.className = 'fx-progress';
            bar.setAttribute('aria-hidden', 'true');
            document.body.append(bar);
            barEl = bar;
        }
    }
    let scrollFrame = 0;
    function onScroll() {
        if (scrollFrame) return;
        scrollFrame = requestAnimationFrame(() => {
            scrollFrame = 0;
            const max = root.scrollHeight - window.innerHeight;
            if (barEl) barEl.style.setProperty('--fx-scroll', max > 0 ? (window.scrollY / max).toFixed(4) : '0');
            if (orbsEl) orbsEl.style.setProperty('--fx-sy', `${Math.round(window.scrollY)}px`);
        });
        soon();
    }

    /* ------------------------------------------- tilt, glow, magnetic (pointer) */
    let pointerFrame = 0;
    let lastHover = [];
    function onPointer(event) {
        if (pointerFrame || !finePointer() || still()) return;
        const { clientX: x, clientY: y, target: hit } = event;
        pointerFrame = requestAnimationFrame(() => {
            pointerFrame = 0;
            if (orbsEl) {
                orbsEl.style.setProperty('--fx-px', (x / window.innerWidth - 0.5).toFixed(3));
                orbsEl.style.setProperty('--fx-py', (y / window.innerHeight - 0.5).toFixed(3));
            }
            const now = [];
            for (let el = hit instanceof Element ? hit : null; el && el !== document.body; el = el.parentElement) {
                if (!el.hasAttribute('data-fx')) continue;
                const box = el.getBoundingClientRect();
                const fx = (x - box.left) / box.width - 0.5;
                const fy = (y - box.top) / box.height - 0.5;
                if (has(el, 'tilt')) {
                    el.style.transform = `perspective(1100px) rotateX(${(-fy * 7).toFixed(2)}deg) rotateY(${(fx * 9).toFixed(2)}deg)`;
                    now.push(el);
                }
                if (has(el, 'magnetic')) {
                    el.style.transform = `translate(${(fx * 10).toFixed(1)}px, ${(fy * 8).toFixed(1)}px)`;
                    now.push(el);
                }
                if (has(el, 'glow')) {
                    el.style.setProperty('--fx-mx', `${(x - box.left).toFixed(0)}px`);
                    el.style.setProperty('--fx-my', `${(y - box.top).toFixed(0)}px`);
                    el.classList.add('fx-lit');
                    now.push(el);
                }
            }
            for (const el of lastHover) if (!now.includes(el)) rest(el);
            lastHover = now;
        });
    }
    function rest(el) {
        el.classList.remove('fx-lit');
        if (has(el, 'tilt') || has(el, 'magnetic')) {
            el.classList.add('fx-settle');
            el.style.transform = '';
            setTimeout(() => el.classList.remove('fx-settle'), 600);
        }
    }

    function prepareGlow(scope) {
        // The light is drawn in ::after; an element that already uses ::after for something keeps it, without the light.
        for (const el of scope.querySelectorAll ? scope.querySelectorAll('[data-fx~="glow"]') : []) {
            if (el.dataset.fxGlow) continue;
            const after = getComputedStyle(el, '::after').content;
            el.dataset.fxGlow = after && after !== 'none' && after !== 'normal' ? 'off' : 'on';
            if (el.dataset.fxGlow === 'on' && getComputedStyle(el).position === 'static') el.style.position = 'relative';
        }
    }

    /* ------------------------------------------------------------------ start */
    function start() {
        root.classList.add('fx-on');
        decorate();
        scan(document.body);
        prepareGlow(document.body);
        onScroll();
        soon();
        new MutationObserver((records) => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    scan(node);
                    prepareGlow(node);
                }
            }
            decorate();
            soon();
        }).observe(document.body, { childList: true, subtree: true });
        window.addEventListener('scroll', onScroll, { passive: true });
        // A page that scrolls inside a panel of its own (not the window) still reveals as it scrolls.
        document.addEventListener('scroll', soon, { passive: true, capture: true });
        window.addEventListener('resize', soon, { passive: true });
        window.addEventListener('wheel', onWheel, { passive: false });
        window.addEventListener('keydown', stopGlide, { passive: true });
        window.addEventListener('pointerdown', stopGlide, { passive: true });
        document.addEventListener('pointermove', onPointer, { passive: true });
        document.addEventListener('pointerleave', () => lastHover.splice(0).forEach(rest));
        // Never leave anything hidden on screen: a look every second, for whatever came into view without a scroll
        // event (a tab that opened, an accordion, a route change). What is still below the fold keeps its reveal.
        setInterval(() => pending.size && sweep(), 1000);
    }
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
