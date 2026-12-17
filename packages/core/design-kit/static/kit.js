/*
 * Fyxable kit for plain HTML pages: the same motion and interface pieces as the
 * React kit, switched on by attributes and the kit's classes. Load it once,
 * after kit.css:  <script src="js/kit.js" defer></script>
 * Everything stays visible if this script never runs, and nothing moves for
 * people who ask for reduced motion.
 */
(() => {
  // What each part of the kit has switched on already, by its selector: startKit runs again when a React page draws
  // new content, and leaves alone what it started before.
  const started = {};

  // 'dark' or 'light': what is really painted under a point, skipping one element (the nav itself); '' for a photo or
  // nothing painted. A hero labelled data-nav="light" that was dark made a weather page's nav dark on dark (17 Dec),
  // so a label counts only where the paint cannot tell.
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const read = new Map();
  const rgba = (value) => {
    if (!read.has(value)) {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = 'rgba(0, 0, 0, 0)';
      pen.fillStyle = value;
      pen.fillRect(0, 0, 1, 1);
      read.set(value, [...pen.getImageData(0, 0, 1, 1).data]);
    }
    return read.get(value);
  };
  const toneAt = (x, y, skip) => {
    if (!pen) return '';
    for (const el of document.elementsFromPoint(x, y)) {
      if (skip.contains(el)) continue;
      if (/^(IMG|VIDEO|CANVAS|PICTURE|IFRAME)$/.test(el.tagName)) return '';
      const look = getComputedStyle(el);
      if (/url\(/.test(look.backgroundImage)) return '';
      const stops = look.backgroundImage.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^()]*\)/g) || [];
      const shades = [look.backgroundColor, ...stops].map(rgba).filter((c) => c[3] > 128).map(([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255).sort((a, b) => a - b);
      if (shades.length) return shades[shades.length >> 1] < 0.5 ? 'dark' : 'light';
    }
    return '';
  };

  /** Switches the kit on for everything on the page that is not switched on yet. */
  function startKit() {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const phone = () => matchMedia('(max-width: 720px)').matches;
    const all = (selector, root = document) => [...root.querySelectorAll(selector)];
    const fresh = (selector) => {
      const seen = (started[selector] ??= new WeakSet());
      return all(selector).filter((el) => !seen.has(el) && seen.add(el));
    };

    /** Calls `seen(el)` once each element is on screen (immediately for reduced motion). */
    const onView = (elements, seen, margin = '0px 0px -12% 0px') => {
      if (!elements.length) return;
      if (still || !('IntersectionObserver' in window)) return elements.forEach(seen);
      const io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          seen(entry.target);
          io.unobserve(entry.target);
        }
      }, { rootMargin: margin });
      elements.forEach((el) => io.observe(el));
    };

    // Reveal: <p data-k-reveal="120"> fades and rises in (the number is a delay in ms).
    const reveals = fresh('[data-k-reveal]');
    reveals.forEach((el) => {
      el.classList.add('k-reveal');
      el.style.setProperty('--k-delay', `${Number(el.dataset.kReveal) || 0}ms`);
    });
    onView(reveals, (el) => el.classList.add('is-in'));

    // Stagger: <div data-k-stagger="90"> reveals its children in turn.
    const staggers = fresh('[data-k-stagger]');
    staggers.forEach((el) => {
      const step = Number(el.dataset.kStagger) || 90;
      [...el.children].forEach((child, i) => {
        child.classList.add('k-reveal');
        child.style.setProperty('--k-delay', `${i * step}ms`);
      });
    });
    onView(staggers, (el) => [...el.children].forEach((child) => child.classList.add('is-in')));

    // Lines: <h1 data-k-lines><span>Built to</span><span><em>outlast</em></span></h1> rises line by line.
    const headlines = fresh('[data-k-lines]');
    headlines.forEach((el) => {
      const step = Number(el.dataset.kLines) || 90;
      // Already in lines (a React page draws them so, as the kit would, and React keeps its own elements in place).
      if (el.querySelector(':scope > .k-line')) return;
      // Each child element is one line; a heading with only text is one line.
      const parts = el.children.length ? [...el.children] : [document.createTextNode(el.textContent)];
      el.textContent = '';
      parts.forEach((part, i) => {
        const line = document.createElement('span');
        line.className = 'k-line';
        const inner = document.createElement('span');
        inner.style.setProperty('--k-delay', `${i * step}ms`);
        inner.append(part);
        line.append(inner);
        el.append(line, ' ');
      });
    });
    onView(headlines, (el) => el.classList.add('is-in'));

    // Fit: every h1, .display and <h2 data-k-fit="3"> keeps its words whole and takes at most that many lines (4 for an
    // h1, 3 for a .display, 1 for nowrap), getting smaller instead: down to 55% of its size for the lines, and further,
    // to 30%, before a word is cut in two. A headline is often longer than its design: "Sourdough, pastries & coffee
    // made by hand each morning", set as a poster title in a half-width hero, split "Sourdo|ugh" and ran eleven lines.
    const fitting = fresh('h1, .display, [data-k-fit]');
    // One heading as it is drawn now: its box, its widest word, how many lines it takes, whether a word breaks.
    const measureFit = (el) => {
      const style = getComputedStyle(el);
      const size = parseFloat(style.fontSize);
      const tops = [];
      let widest = 0;
      let cut = el.scrollWidth > el.clientWidth + 1;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const word of node.textContent.matchAll(/[^\s—–-]+/g)) {
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const rects = [...range.getClientRects()].filter((r) => r.width > 0);
          if (!rects.length) continue;
          // A word on two lines is a word cut in half; its width is both parts.
          if (rects.some((r) => Math.abs(r.top - rects[0].top) > size * 0.4)) cut = true;
          widest = Math.max(widest, rects.reduce((sum, r) => sum + r.width, 0));
          tops.push(rects[0].top);
        }
      }
      const lines = tops.sort((a, b) => a - b).filter((top, i) => i === 0 || top - tops[i - 1] > size * 0.4).length;
      const most = Number(el.dataset.kFit) || (style.whiteSpace === 'nowrap' ? 1 : el.matches('.display') ? 3 : 4);
      return { el, size, box: el.clientWidth, overflow: el.scrollWidth, widest, lines, most, cut };
    };
    // Every heading measured first and then all resized together, at most three times: one at a time, each step
    // re-laid out the whole page, and a long page of headlines took the browser more than 40 seconds.
    const fitAll = () => {
      fitting.forEach((el) => (el.style.fontSize = ''));
      const base = new Map();
      for (let pass = 0; pass < 3; pass++) {
        const measured = fitting.filter((el) => el.getClientRects().length).map(measureFit);
        let changed = false;
        for (const m of measured) {
          if (!base.has(m.el)) base.set(m.el, m.size);
          const start = base.get(m.el);
          let scale = 1;
          if (m.cut || m.widest > m.box) scale = Math.min(scale, (m.box / Math.max(m.widest, m.overflow, 1)) * 0.97);
          if (m.lines > m.most) scale = Math.min(scale, (m.most / m.lines) * 1.05);
          if (scale >= 0.995 && !(m.cut && pass > 0)) continue;
          // Down to 55% of its size for the lines, and to 30% before a word is cut in two.
          const floor = start * (m.cut || m.widest > m.box ? 0.3 : 0.55);
          const next = Math.max(floor, m.size * Math.min(scale, 0.97));
          if (next < m.size - 0.2) {
            m.el.style.fontSize = `${next.toFixed(1)}px`;
            changed = true;
          }
        }
        if (!changed) break;
      }
    };
    if (fitting.length) {
      fitAll();
      document.fonts?.ready.then(fitAll);
      let wait;
      addEventListener('resize', () => {
        clearTimeout(wait);
        wait = setTimeout(fitAll, 150);
      });
    }

    // Marquee: <div data-k-marquee="28"><span>Design</span><span>Build</span></div> runs as an endless band.
    fresh('[data-k-marquee]').forEach((el) => {
      el.style.setProperty('--k-duration', `${Number(el.dataset.kMarquee) || 30}s`);
      // Already a track (a React page draws it so): only the band's class and speed.
      if (el.querySelector(':scope > .k-marquee-track')) return void el.classList.add('k-marquee');
      const items = [...el.children];
      const track = document.createElement('div');
      track.className = 'k-marquee-track';
      items.forEach((item) => item.classList.add('k-marquee-item'));
      track.append(...items);
      const copy = document.createElement('span');
      copy.setAttribute('aria-hidden', 'true');
      copy.style.display = 'contents';
      items.forEach((item) => copy.append(item.cloneNode(true)));
      track.append(copy);
      el.classList.add('k-marquee');
      if (el.dataset.reverse !== undefined) el.dataset.reverse = 'true';
      el.append(track);
    });

    // Count up: <span data-k-count="240" data-suffix="+">240+</span> (the text is the fallback).
    const counters = fresh('[data-k-count]');
    onView(counters, (el) => {
      const to = Number(el.dataset.kCount) || 0;
      const suffix = el.dataset.suffix || '';
      if (still) return void (el.textContent = `${to.toLocaleString()}${suffix}`);
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / 1600);
        el.textContent = `${Math.round(to * (1 - Math.pow(1 - t, 3))).toLocaleString()}${suffix}`;
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });

    // Scroll highlight: <p data-k-highlight="purpose,care">…</p> lights its words up as it is read.
    fresh('[data-k-highlight]').forEach((el) => {
      const accent = (el.dataset.kHighlight || '').split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
      const words = el.textContent.trim().split(/\s+/);
      el.classList.add('k-highlight');
      el.textContent = '';
      const spans = words.map((word, i) => {
        const span = document.createElement('span');
        span.className = `k-w${accent.some((a) => word.toLowerCase().includes(a)) ? ' accent' : ''}`;
        span.textContent = word;
        el.append(span, i < words.length - 1 ? ' ' : '');
        return span;
      });
      const update = () => {
        const r = el.getBoundingClientRect();
        const start = innerHeight * 0.8;
        const p = still ? 1 : Math.min(1, Math.max(0, (start - r.top) / (start - innerHeight * 0.3 + r.height)));
        const lit = Math.round(p * spans.length);
        spans.forEach((span, i) => span.classList.toggle('on', i < lit));
      };
      addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
      update();
    });

    // Parallax: <span data-k-parallax="60"> drifts with the scroll, measured against its parent.
    const drifting = fresh('[data-k-parallax]');
    if (!still && drifting.length) {
      const tick = () => {
        for (const el of drifting) {
          const r = (el.parentElement || el).getBoundingClientRect();
          if (r.bottom < -200 || r.top > innerHeight + 200) continue;
          const p = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height)));
          el.style.transform = `translate3d(0, ${((Number(el.dataset.kParallax) || 50) * (1 - 2 * p)).toFixed(2)}px, 0)`;
        }
      };
      addEventListener('scroll', () => requestAnimationFrame(tick), { passive: true });
      tick();
    }

    // Pointer tilt: <div data-k-tilt> leans a little toward the mouse (a real mouse only).
    const tilting = fresh('[data-k-tilt]');
    if (!still && tilting.length && matchMedia('(pointer: fine)').matches) {
      let goal = { x: 0, y: 0 };
      const now = { x: 0, y: 0 };
      let raf = 0;
      const tick = () => {
        now.x += (goal.x - now.x) * 0.055;
        now.y += (goal.y - now.y) * 0.055;
        for (const el of tilting) {
          const max = Number(el.dataset.kTilt) || 1.6;
          el.style.transform = `perspective(1200px) rotateX(${(-now.y * max).toFixed(3)}deg) rotateY(${(now.x * max).toFixed(3)}deg) translate3d(${(now.x * 20).toFixed(2)}px, ${(now.y * 20).toFixed(2)}px, 0)`;
        }
        raf = Math.abs(goal.x - now.x) + Math.abs(goal.y - now.y) > 0.001 ? requestAnimationFrame(tick) : 0;
      };
      addEventListener('pointermove', (e) => {
        goal = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 };
        if (!raf) raf = requestAnimationFrame(tick);
      }, { passive: true });
    }

    // Image frames: .k-frame-clip zooms its photo in when first seen.
    onView(fresh('.k-frame-clip'), (el) => el.classList.add('is-in'), '0px 0px -8% 0px');

    // Timeline: each .k-step waits until it is reached.
    const steps = fresh('.k-step');
    steps.forEach((el, i) => {
      el.classList.add('k-armed');
      el.style.setProperty('--k-delay', `${i * 40}ms`);
    });
    onView(steps, (el) => el.classList.add('is-in'));

    // Site nav: <header class="k-site-nav k-site-nav-bar"> frosts on scroll, reads over light and dark sections,
    // marks the section on screen, and gets a full-screen menu on phones built from its own links.
    fresh('.k-site-nav').forEach((nav) => {
      const links = all('.k-site-links a', nav);
      const update = () => {
        const solid = scrollY > 40;
        nav.classList.toggle('solid', solid);
        const under = solid ? '' : toneAt(innerWidth / 2, 40, nav) || all('[data-nav]').filter((el) => {
          const r = el.getBoundingClientRect();
          return r.top <= 40 && r.bottom >= 40;
        }).pop()?.dataset.nav;
        nav.classList.toggle('over-dark', under === 'dark');
        nav.classList.toggle('over-light', under === 'light');
      };
      addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
      update();
      const sections = links.map((a) => document.getElementById((a.getAttribute('href') || '').slice(1))).filter(Boolean);
      if ('IntersectionObserver' in window && sections.length) {
        const io = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            links.forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === `#${entry.target.id}`));
          }
        }, { rootMargin: '-45% 0px -50% 0px' });
        sections.forEach((s) => io.observe(s));
      }
      if (!links.length) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'k-site-menu';
      button.setAttribute('aria-label', 'Open the menu');
      button.setAttribute('aria-expanded', 'false');
      button.innerHTML = '<span></span><span></span>';
      nav.append(button);
      const cta = nav.querySelector('.k-site-cta');
      let menu;
      let before;
      const close = () => {
        if (!menu) return;
        menu.remove();
        menu = undefined;
        document.body.style.overflow = '';
        button.setAttribute('aria-expanded', 'false');
        before?.focus();
      };
      button.addEventListener('click', () => {
        before = document.activeElement;
        menu = document.createElement('div');
        menu.className = 'k-menu';
        menu.setAttribute('role', 'dialog');
        menu.setAttribute('aria-modal', 'true');
        menu.setAttribute('aria-label', 'Menu');
        const shut = document.createElement('button');
        shut.type = 'button';
        shut.className = 'k-menu-close';
        shut.textContent = 'Close';
        shut.addEventListener('click', close);
        const list = document.createElement('nav');
        list.className = 'k-menu-links';
        links.forEach((link, i) => {
          const a = document.createElement('a');
          a.href = link.getAttribute('href');
          a.textContent = link.textContent;
          a.style.setProperty('--k-delay', `${i * 60}ms`);
          a.addEventListener('click', close);
          list.append(a);
        });
        menu.append(shut, list);
        if (cta) {
          const a = document.createElement('a');
          a.className = 'k-menu-cta';
          a.href = cta.getAttribute('href');
          a.textContent = cta.textContent;
          a.addEventListener('click', close);
          menu.append(a);
        }
        document.body.append(menu);
        document.body.style.overflow = 'hidden';
        button.setAttribute('aria-expanded', 'true');
        list.querySelector('a')?.focus();
      });
      addEventListener('keydown', (e) => {
        if (e.key === 'Escape') close();
      });
    });

    // Stacked sections: <div class="k-stack"><section class="k-stack-section"><div class="k-stack-panel">…
    fresh('.k-stack').forEach((stack) => {
      const sections = all(':scope > .k-stack-section', stack);
      if (still) return;
      sections.forEach((section, i) => {
        section.style.zIndex = String(i + 1);
        const last = i === sections.length - 1;
        if (last) section.classList.add('last');
        const measure = () => {
          if (!last) section.style.top = `${Math.min(0, innerHeight - section.offsetHeight)}px`;
        };
        measure();
        addEventListener('resize', measure);
        const panel = section.querySelector('.k-stack-panel');
        if (!i || !panel) return;
        const turn = () => {
          const tilt = phone() ? 8 : Number(stack.dataset.tilt) || 25;
          const t = Math.min(1, Math.max(0, (innerHeight - section.getBoundingClientRect().top) / (innerHeight * 0.8)));
          const angle = tilt * Math.pow(1 - t, 3);
          panel.style.transform = angle > 0.01 ? `rotate(${angle.toFixed(3)}deg)` : '';
        };
        addEventListener('scroll', () => requestAnimationFrame(turn), { passive: true });
        turn();
      });
    });

    // Sideways track: <section class="k-hs"><div class="k-hs-frame"><div class="k-hs-track"><div class="k-hs-item">…
    fresh('.k-hs').forEach((section) => {
      const frame = section.querySelector('.k-hs-frame');
      const track = section.querySelector('.k-hs-track');
      if (!frame || !track) return;
      let overflow = 0;
      const layout = () => {
        const native = still || phone();
        section.classList.toggle('native', native);
        overflow = native ? 0 : Math.max(0, track.scrollWidth - frame.clientWidth);
        section.style.height = native ? '' : `calc(100dvh + ${overflow}px)`;
        move();
      };
      const move = () => {
        if (!overflow) return void (track.style.transform = '');
        const r = section.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
        track.style.transform = `translate3d(${(-p * overflow).toFixed(1)}px, 0, 0)`;
      };
      addEventListener('resize', layout);
      addEventListener('scroll', () => requestAnimationFrame(move), { passive: true });
      layout();
    });

    // Sign-up: <form data-k-signup="Thank you."> with a <p class="signup-note">: the note says the thanks, and the page
    // stays where it is.
    fresh('form[data-k-signup]').forEach((form) => {
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const note = form.querySelector('.signup-note');
        if (note) note.textContent = form.dataset.kSignup || 'Thank you.';
      });
    });

    // Forms: <form class="k-form k-form-line" data-k-enquiry data-success="Thank you.|Your message is in.">
    // with .k-field blocks (input then label) and .k-choices pills; checks the fields, keeps a copy, thanks the person.
    fresh('.k-field input, .k-field textarea').forEach((field) => {
      const mark = () => field.closest('.k-field').classList.toggle('filled', !!field.value);
      field.addEventListener('input', mark);
      mark();
    });
    fresh('.k-choices input').forEach((input) => {
      input.addEventListener('change', () => all(`input[name="${input.name}"]`, input.closest('.k-choices')).forEach((i) => i.closest('label').classList.toggle('on', i.checked)));
    });
    fresh('form[data-k-enquiry]').forEach((form) => {
      form.noValidate = true;
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        let ok = true;
        all('.k-field', form).forEach((block) => {
          const field = block.querySelector('input, textarea');
          if (!field) return;
          block.querySelector('.k-field-error')?.remove();
          const value = field.value.trim();
          const problem = field.required && !value ? 'Required' : field.type === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? 'Enter a valid email address' : '';
          if (problem) field.setAttribute('aria-invalid', 'true');
          else field.removeAttribute('aria-invalid');
          if (problem) {
            ok = false;
            const note = document.createElement('span');
            note.className = 'k-field-error';
            note.textContent = problem;
            block.append(note);
          }
        });
        if (!ok) return;
        const data = Object.fromEntries(new FormData(form));
        try {
          const key = form.dataset.kEnquiry || 'enquiries';
          localStorage.setItem(key, JSON.stringify([...JSON.parse(localStorage.getItem(key) || '[]'), { ...data, sentAt: new Date().toISOString() }]));
        } catch {
          // Private browsing or a full store: still thank the person.
        }
        const [title, text] = (form.dataset.success || 'Thank you.|Your message is in.').split('|');
        const done = document.createElement('div');
        done.className = 'k-form-success';
        done.setAttribute('role', 'status');
        done.innerHTML = '<span class="k-form-tick" aria-hidden="true">✓</span><strong></strong><p></p>';
        done.querySelector('strong').textContent = title;
        done.querySelector('p').textContent = text || '';
        form.replaceWith(done);
      });
    });
  }

  startKit();
})();
