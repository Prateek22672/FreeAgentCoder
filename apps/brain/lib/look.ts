/**
 * Fyxable's colours: dark, unless this person chose the light ones here before. The choice sits on <html data-fz="light">
 * and in this browser, and nothing else on the site reads it.
 */
const KEY = 'fyxable.look';

/** Runs in the page before it is drawn, so someone who chose light never sees a dark flash. */
export const LOOK_SCRIPT = `try{if(localStorage.getItem('${KEY}')==='light')document.documentElement.dataset.fz='light'}catch(e){}`;

export const isLight = () => document.documentElement.dataset.fz === 'light';

/** For arriving from another page of the site without a full load, where LOOK_SCRIPT does not run. */
export function recallLook(): boolean {
    let light = isLight();
    try {
        light = window.localStorage.getItem(KEY) === 'light';
    } catch {
        // No storage in this window: what is on the page stands.
    }
    paintLook(light);
    return light;
}

export function chooseLook(light: boolean): void {
    paintLook(light);
    try {
        window.localStorage.setItem(KEY, light ? 'light' : 'dark');
    } catch {
        // It holds until the page is closed.
    }
}

function paintLook(light: boolean): void {
    if (light) document.documentElement.dataset.fz = 'light';
    else delete document.documentElement.dataset.fz;
}
