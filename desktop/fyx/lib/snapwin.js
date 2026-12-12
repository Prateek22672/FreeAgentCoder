'use strict';

/**
 * Snapshot runs never put a window on the person's real desktop (5 Dec 2026). Every window a snapshot makes is moved `off` px
 * up and to the left (-4000, far outside any screen) and told about its position in the screen's own numbers, so the layout code
 * that reads getBounds() and calls setBounds() works unchanged. It also never takes the keyboard (focus does nothing, show is
 * showInactive). Only methods of the window object are replaced; nothing about the system is touched.
 */
function keepOffscreen(w, off) {
    const raw = { getBounds: w.getBounds.bind(w), setBounds: w.setBounds.bind(w), setPosition: w.setPosition.bind(w), showInactive: w.showInactive.bind(w) };
    w.getBounds = () => {
        const b = raw.getBounds();
        return { ...b, x: b.x - off, y: b.y - off };
    };
    w.getPosition = () => {
        const b = w.getBounds();
        return [b.x, b.y];
    };
    w.setBounds = (b, animate) => {
        const cur = w.getBounds();
        raw.setBounds({ x: Math.round(b.x ?? cur.x) + off, y: Math.round(b.y ?? cur.y) + off, width: Math.round(b.width ?? cur.width), height: Math.round(b.height ?? cur.height) }, animate);
    };
    w.setPosition = (x, y, animate) => raw.setPosition(Math.round(x) + off, Math.round(y) + off, animate);
    w.center = () => undefined;
    w.show = () => raw.showInactive();
    w.focus = () => undefined;
    raw.setPosition(off, off);
    return w;
}

module.exports = { keepOffscreen };
