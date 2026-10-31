'use strict';

/* Over a picture of the screen: drag a box around what FreeAgentCoder should see. Nothing is sent from here; the
   chosen area goes back to Fyx, which shows it before anything leaves the computer. */

const img = document.getElementById('shot');
const dim = document.getElementById('dim');
const box = document.getElementById('box');
const size = document.getElementById('size');
let start = null;

function rect(e) {
    const x = Math.min(start.x, e.clientX);
    const y = Math.min(start.y, e.clientY);
    return { x, y, w: Math.abs(e.clientX - start.x), h: Math.abs(e.clientY - start.y) };
}

function draw(r) {
    box.hidden = false;
    dim.hidden = true;
    box.style.left = `${r.x}px`;
    box.style.top = `${r.y}px`;
    box.style.width = `${r.w}px`;
    box.style.height = `${r.h}px`;
    size.textContent = `${Math.round(r.w)} × ${Math.round(r.h)}`;
}

window.fyx.onCapture(({ image, demo }) => {
    img.src = image;
    // For a snapshot: a box already drawn.
    if (demo) {
        draw(demo);
    }
});

addEventListener('mousedown', (e) => {
    start = { x: e.clientX, y: e.clientY };
    draw({ x: e.clientX, y: e.clientY, w: 0, h: 0 });
});
addEventListener('mousemove', (e) => start && draw(rect(e)));
addEventListener('mouseup', (e) => {
    if (!start) {
        return;
    }
    const r = rect(e);
    start = null;
    if (r.w < 8 || r.h < 8) {
        box.hidden = true;
        dim.hidden = false;
        return;
    }
    window.fyx.captured(r);
});
addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        window.fyx.captured(null);
    } else if (e.key === 'Enter') {
        window.fyx.captured({ x: 0, y: 0, w: innerWidth, h: innerHeight });
    }
});
