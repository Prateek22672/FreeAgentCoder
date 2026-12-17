import { DESK } from './config.js';

/**
 * Where the desk is kept. Without accounts: this browser (localStorage). In an app with sign-in: the server, under the
 * signed-in account (GET and PUT /api/desk), so the same desk opens on every computer and phone. store.js reads and
 * writes through here and the screens never know which; the desk's parts (items, bills, log…) are sent when they change.
 */
let server = null;

async function ask(url, options = {}) {
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  const body = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || `The server answered ${response.status}.`), { status: response.status });
  return body;
}

/**
 * Before any screen opens: who is signed in, and their desk. { user } when signed in, { user: null } when not, with a
 * problem to show when the server cannot be reached.
 */
export async function openDesk() {
  try {
    const me = await ask('/api/auth/me');
    if (!me.user) return { user: null };
    const desk = await ask('/api/desk');
    server = { user: me.user, last: { ...desk.data }, pending: {}, sending: false, timer: 0, wait: 2000 };
    return { user: me.user };
  } catch {
    return { user: null, problem: 'The server is not answering. Start it (npm run dev), then reload this page.' };
  }
}

/** The signed-in person ({ name, email }), or null in a desk kept in the browser. */
export const account = () => server?.user ?? null;

/** Whether the desk is kept on the server. */
export const onServer = () => server !== null;

/** The desk saved under key: from the server once signed in, else from this browser. Null when there is none. */
export function readSaved(key) {
  if (server) return key === DESK.storageKey && Object.keys(server.last).length ? { ...server.last } : null;
  try {
    return typeof localStorage === 'undefined' ? null : JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

/** Keeps the desk: in this browser at once, or its changed parts sent to the server a moment later. */
export function writeSaved(key, state) {
  if (!server) {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      // Storage full or blocked: the desk keeps working for this visit.
    }
    return;
  }
  for (const [part, value] of Object.entries(state)) if (server.last[part] !== value) server.pending[part] = value;
  server.last = { ...state };
  clearTimeout(server.timer);
  server.timer = setTimeout(send, 300);
}

async function send() {
  if (!server) return;
  server.timer = 0;
  if (server.sending || server.signedOut || !Object.keys(server.pending).length) return;
  const parts = server.pending;
  server.pending = {};
  server.sending = true;
  try {
    await ask('/api/desk', { method: 'PUT', body: JSON.stringify({ parts }) });
    server.wait = 2000;
    notice('');
  } catch (error) {
    // Kept to send again, under anything changed since; nothing typed is dropped.
    server.pending = { ...parts, ...server.pending };
    if (error.status === 401) {
      server.signedOut = true;
      notice('Signed out on this device, so the last change is not saved. Sign in again to save it.', true);
    } else {
      notice('Not saved yet: the server is not answering. Trying again…');
      server.timer = setTimeout(send, server.wait);
      server.wait = Math.min(server.wait * 2, 20000);
    }
  } finally {
    server.sending = false;
  }
  // Changed again while this was on its way: sent next.
  if (!server.timer && !server.signedOut && Object.keys(server.pending).length) server.timer = setTimeout(send, 300);
}

/** Saves what is waiting now: before signing out. True when nothing is left unsaved. */
async function flush() {
  if (!server) return true;
  clearTimeout(server.timer);
  for (let i = 0; i < 50 && server.sending; i++) await new Promise((resolve) => setTimeout(resolve, 100));
  await send();
  clearTimeout(server.timer);
  return !Object.keys(server.pending).length;
}

/** A small line at the bottom of the screen while a change is not saved, and why. */
function notice(text, signIn = false) {
  if (typeof document === 'undefined') return;
  let line = document.querySelector('.desk-saving');
  if (!text) {
    line?.remove();
    return;
  }
  if (!line) {
    line = document.createElement('div');
    line.className = 'desk-saving';
    line.setAttribute('role', 'status');
    document.body.append(line);
  }
  line.textContent = text;
  if (signIn) {
    const again = document.createElement('button');
    again.type = 'button';
    again.textContent = 'Sign in';
    again.onclick = () => window.location.reload();
    line.append(' ', again);
  }
}

if (typeof window !== 'undefined') {
  // Closing the tab with a change still on its way asks first.
  window.addEventListener('beforeunload', (event) => {
    if (server && (server.sending || Object.keys(server.pending).length)) event.preventDefault();
  });
}

/** Signs in, or makes the account first ({ name } given), then opens the desk. Returns a problem to show, if any. */
export async function signIn({ name, email, password }) {
  try {
    await ask(name !== undefined ? '/api/auth/signup' : '/api/auth/login', { method: 'POST', body: JSON.stringify(name !== undefined ? { name, email, password } : { email, password }) });
  } catch (error) {
    return error.status ? error.message : 'The server is not answering. Try again in a moment.';
  }
  window.location.reload();
  return '';
}

/** Signs out once every change is saved, and shows the sign-in screen. */
export async function signOut() {
  if (!(await flush()) && !window.confirm('The last change is not saved yet. Sign out anyway?')) return;
  await ask('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
  window.location.reload();
}
