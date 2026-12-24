/**
 * What runs inside the frame of a plain page, next to the page itself. It speaks to the workbench only through messages:
 *   in:  { fy: 'words', on } · { fy: 'colours', colours } · { fy: 'notes', notes }
 *   out: { fy: 'words', index, text } · { fy: 'fixed' } · { fy: 'error', text } · { fy: 'ready' }
 * Its own elements have names of their own (fy-…), so no rule of the page can match them. Plain JavaScript in a string,
 * because it is put into the page's source.
 */
export const FRAME_SCRIPT = String.raw`(function () {
  var parentWindow = window.parent, wordsOn = false, editing = null, notes = [];
  function say(message) { parentWindow.postMessage(message, '*'); }
  var style = document.createElement('style');
  style.textContent = 'fy-box,fy-dot,fy-note{position:fixed;z-index:2147483000;box-sizing:border-box;margin:0}'
    + 'fy-box{display:none;pointer-events:none;border:2px solid #f26b3e;border-radius:4px}'
    + 'fy-dot{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#f26b3e;color:#121214;font:700 15px/1 system-ui,sans-serif;letter-spacing:0;cursor:pointer;box-shadow:0 0 0 3px #fff,0 8px 20px rgb(0 0 0/.35)}'
    + 'fy-note{display:none;width:min(270px,calc(100vw - 24px));padding:14px 16px;border-radius:12px;background:#121214;color:#fff;font:500 15px/1.42 system-ui,sans-serif;letter-spacing:0;text-align:left;text-transform:none;box-shadow:0 18px 40px rgb(0 0 0/.4)}'
    + 'fy-edit{display:inline;outline:2px solid #f26b3e;outline-offset:4px;border-radius:2px;cursor:text;white-space:pre-wrap;user-select:text;-webkit-user-select:text}'
    + 'html[data-fy-words],html[data-fy-words] *{cursor:text!important}';
  document.head.appendChild(style);
  var box = document.createElement('fy-box'), note = document.createElement('fy-note'), dots = [];
  document.documentElement.append(box, note);

  function numberOf(node) {
    var before = node && node.previousSibling;
    var found = before && before.nodeType === 8 && /^w(\d+)$/.exec(before.data);
    return found ? Number(found[1]) : -1;
  }
  function wordsAt(x, y) {
    var node = null;
    if (document.caretPositionFromPoint) { var p = document.caretPositionFromPoint(x, y); node = p && p.offsetNode; }
    else if (document.caretRangeFromPoint) { var r = document.caretRangeFromPoint(x, y); node = r && r.startContainer; }
    var inside = function (n) {
      var range = document.createRange(); range.selectNodeContents(n);
      return Array.prototype.some.call(range.getClientRects(), function (c) { return x >= c.left - 6 && x <= c.right + 6 && y >= c.top - 6 && y <= c.bottom + 6; });
    };
    if (node && node.nodeType === 3 && node.data.trim() && inside(node)) return node;
    // Large letters with little room between the lines: ask what is under the pointer instead.
    var el = document.elementFromPoint(x, y);
    var walk = el && document.createTreeWalker(el, 4), next;
    while (walk && (next = walk.nextNode())) if (next.data.trim() && inside(next)) return next;
    return null;
  }
  function outline(node) {
    if (!node) { box.style.display = 'none'; return; }
    var range = document.createRange(); range.selectNodeContents(node);
    var r = range.getBoundingClientRect();
    box.style.cssText = 'display:block;left:' + (r.left - 6) + 'px;top:' + (r.top - 4) + 'px;width:' + (r.width + 12) + 'px;height:' + (r.height + 8) + 'px';
  }
  function finish(keep) {
    if (!editing) return;
    var now = editing; editing = null;
    var text = now.el.textContent.replace(/\s+/g, ' ').trim();
    var changed = keep && text && text !== now.old.trim();
    var back = document.createTextNode(changed ? /^\s*/.exec(now.old)[0] + text + /\s*$/.exec(now.old)[0] : now.old);
    if (now.el.parentNode) now.el.parentNode.replaceChild(back, now.el);
    if (changed) say({ fy: 'words', index: now.index, text: text });
  }
  function edit(node) {
    var index = numberOf(node);
    if (index < 0 || (node.parentNode && node.parentNode.namespaceURI !== 'http://www.w3.org/1999/xhtml')) { say({ fy: 'fixed' }); return; }
    var el = document.createElement('fy-edit');
    el.setAttribute('contenteditable', 'plaintext-only');
    if (el.contentEditable !== 'plaintext-only') el.setAttribute('contenteditable', 'true');
    el.spellcheck = false;
    editing = { el: el, old: node.data, index: index };
    el.textContent = node.data.replace(/\s+/g, ' ').trim();
    node.parentNode.replaceChild(el, node);
    outline(null);
    el.focus();
    var range = document.createRange(); range.selectNodeContents(el);
    var picked = getSelection(); picked.removeAllRanges(); picked.addRange(range);
    el.addEventListener('blur', function () { finish(true); });
    el.addEventListener('keydown', function (event) {
      event.stopPropagation();
      if (event.key === 'Enter') { event.preventDefault(); finish(true); }
      if (event.key === 'Escape') { event.preventDefault(); finish(false); }
    });
  }
  addEventListener('pointermove', function (event) { if (wordsOn && !editing) outline(wordsAt(event.clientX, event.clientY)); }, true);
  addEventListener('scroll', function () { outline(null); }, true);
  ['pointerdown', 'mousedown', 'click', 'submit'].forEach(function (kind) {
    addEventListener(kind, function (event) {
      var own = event.target && event.target.closest && event.target.closest('fy-edit,fy-dot,fy-note');
      if (!own && note.style.display === 'block' && kind === 'pointerdown') note.style.display = 'none';
      if (own || !wordsOn) return;
      event.preventDefault(); event.stopPropagation();
      if (kind === 'pointerdown' && editing) { finish(true); return; }
      if (kind === 'click') { var node = wordsAt(event.clientX, event.clientY); if (node) edit(node); }
    }, true);
  });
  // A link that leaves the page opens beside it: this frame is only for the page.
  addEventListener('click', function (event) {
    var link = event.target && event.target.closest && event.target.closest('a[href]');
    if (!link || wordsOn) return;
    var to = link.getAttribute('href');
    if (to.charAt(0) === '#') {
      event.preventDefault();
      var goal = to.length > 1 ? document.getElementById(decodeURIComponent(to.slice(1))) : document.documentElement;
      if (goal) goal.scrollIntoView({ behavior: 'smooth' });
    } else if (/^(https?:|mailto:|tel:)/i.test(to)) link.target = '_blank';
    else event.preventDefault();
  });

  function place() {
    dots.forEach(function (dot) {
      var r = dot.of.getBoundingClientRect();
      var x = Math.min(innerWidth - 42, Math.max(12, r.left + Math.min(r.width, innerWidth) * .5 - 15)), y = Math.max(12, r.top + Math.min(r.height * .5, innerHeight * .4) - 15);
      dot.el.style.left = x + 'px'; dot.el.style.top = y + 'px';
      dot.el.style.visibility = r.bottom < 0 || r.top > innerHeight ? 'hidden' : 'visible';
    });
    if (dots.length) requestAnimationFrame(place);
  }
  function open(dot) {
    note.textContent = dot.text; note.style.display = 'block';
    var x = parseFloat(dot.el.style.left), y = parseFloat(dot.el.style.top);
    note.style.left = Math.max(12, Math.min(innerWidth - note.offsetWidth - 12, x + 40)) + 'px';
    note.style.top = Math.max(12, Math.min(innerHeight - note.offsetHeight - 12, y - 8)) + 'px';
  }
  function show(list) {
    dots.forEach(function (dot) { dot.el.remove(); }); dots = []; note.style.display = 'none';
    list.forEach(function (text, i) {
      var of = document.querySelector('[data-n="' + (i + 1) + '"]');
      if (!of) return;
      var el = document.createElement('fy-dot'), dot = { el: el, of: of, text: String(text) };
      el.textContent = i + 1; el.tabIndex = 0; el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'Why it works, ' + (i + 1));
      el.addEventListener('pointerenter', function () { open(dot); });
      el.addEventListener('focus', function () { open(dot); });
      el.addEventListener('click', function () { open(dot); });
      dots.push(dot); document.documentElement.append(el);
    });
    place();
  }

  addEventListener('message', function (event) {
    var m = event.source === parentWindow && event.data;
    if (!m) return;
    if (m.fy === 'words') { wordsOn = !!m.on; document.documentElement.toggleAttribute('data-fy-words', wordsOn); if (!wordsOn) { finish(true); outline(null); } }
    if (m.fy === 'colours') m.colours.forEach(function (hex, i) { document.documentElement.style.setProperty('--c' + (i + 1), hex); });
    if (m.fy === 'notes') show(m.notes || []);
  });
  addEventListener('error', function (event) { if (event.message) say({ fy: 'error', text: String(event.message).slice(0, 300) }); });
  say({ fy: 'ready' });
})();`;
