import { promises as fs } from 'node:fs';
import * as path from 'node:path';

/**
 * A browser extension's own pages (its popup, its options page) loaded as plain pages for a check have no `chrome`
 * to call. On 16 Dec a reading-list extension's popup threw "Cannot read properties of undefined (reading
 * 'sendMessage')" in every check; the agent rightly called that expected, was sent back to fix it again and again,
 * and paused at 513K tokens, where the same build had taken 296K that morning.
 *
 * Served with this, such a page gets a stand-in for the extension APIs, and the extension runs beside it as it would
 * in the browser: its background script in a hidden frame of its own, answering the page's messages, and its content
 * scripts in a hidden sample article that the "current tab" points to. Storage is kept for the browser session, and
 * the background hears onInstalled once. So "Save page" in a popup really saves, and the check sees the list change;
 * an error left in the background or the popup is still an error.
 */

/** What of an extension its pages need: paths are addresses from its folder, which is the one served. */
export interface ExtensionSetup {
    /** The folder with its manifest.json. */
    dir: string;
    background: string[];
    module: boolean;
    content: string[];
    manifest: Record<string, unknown>;
    messages: Record<string, { message?: string }>;
}

/** The address of a file of the extension, from the served folder. */
function address(root: string, dir: string, file: string): string | undefined {
    const relative = path.relative(root, path.resolve(dir, file.replace(/^\/+/, '')));
    return relative && !relative.startsWith('..') && !path.isAbsolute(relative) ? `/${relative.split(path.sep).map(encodeURIComponent).join('/')}` : undefined;
}

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);

/**
 * The extension a page belongs to: the nearest manifest.json with a manifest_version on the way from the page's
 * folder up to `root` (the workspace). Undefined for a page that is not part of an extension.
 */
export async function findExtension(root: string, page: string): Promise<ExtensionSetup | undefined> {
    const top = path.resolve(root);
    let dir = path.dirname(path.resolve(root, page));
    for (;;) {
        const relative = path.relative(top, dir);
        if (relative.startsWith('..') || path.isAbsolute(relative)) {
            return undefined;
        }
        let manifest: Record<string, unknown> | undefined;
        try {
            const parsed: unknown = JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8'));
            manifest = parsed && typeof parsed === 'object' && !Array.isArray(parsed) && typeof (parsed as Record<string, unknown>).manifest_version === 'number' ? (parsed as Record<string, unknown>) : undefined;
        } catch {
            manifest = undefined;
        }
        if (manifest) {
            const background = (manifest.background ?? {}) as Record<string, unknown>;
            const files = typeof background.service_worker === 'string' ? [background.service_worker] : strings(background.scripts);
            const content = (Array.isArray(manifest.content_scripts) ? manifest.content_scripts : []).flatMap((entry: unknown) => strings((entry as Record<string, unknown> | null)?.js));
            const at = (file: string) => address(dir, dir, file);
            let messages: ExtensionSetup['messages'] = {};
            if (typeof manifest.default_locale === 'string') {
                try {
                    messages = JSON.parse(await fs.readFile(path.join(dir, '_locales', manifest.default_locale, 'messages.json'), 'utf8')) as ExtensionSetup['messages'];
                } catch {
                    messages = {};
                }
            }
            return {
                dir,
                background: files.map(at).filter((item): item is string => !!item),
                module: background.type === 'module',
                content: [...new Set(content.map(at).filter((item): item is string => !!item))],
                manifest,
                messages,
            };
        }
        if (dir === top) {
            return undefined;
        }
        dir = path.dirname(dir);
    }
}

/**
 * The "current tab" an extension's popup acts on: a sample article on the check's own server, at a real http address
 * (content scripts read location.href), with the extension's content scripts in it (`?s=` lists them).
 */
export const SAMPLE_PATH = '/__fac_sample/a-sample-article';

export function sampleArticle(requestUrl: string): string {
    const listed = new URL(requestUrl, 'http://x').searchParams.get('s') ?? '';
    const scripts = listed.split(',').filter((src) => /^\/[^\s"'<>]*$/.test(src));
    const icon = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 16 16%22%3E%3Crect width=%2216%22 height=%2216%22 rx=%224%22 fill=%22%23888%22/%3E%3C/svg%3E';
    return (
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>A sample article</title><link rel="icon" href="${icon}">` +
        '<meta name="description" content="A short article an extension acts on while it is checked.">' +
        '<script>if (parent !== window && parent.__facExt) parent.__facExt.install(window, "content");</script></head>' +
        '<body><article><h1>A sample article</h1><p>A short page the extension\'s content scripts run in while it is checked.</p></article>' +
        scripts.map((src) => `<script src="${src}"></script>`).join('') +
        '</body></html>'
    );
}

/** The script that sets the stand-in up, run before the page's own scripts. */
export function extensionShim(setup: ExtensionSetup): string {
    const { dir: _dir, ...config } = setup;
    return `(${IN_PAGE})(${JSON.stringify({ ...config, sample: SAMPLE_PATH })});`;
}

/**
 * Where a page of an extension is served from: the extension's own folder (a popup in popup/ needs the background
 * script beside the manifest), the page's address there, and the stand-in to run first. Undefined for other pages.
 */
export async function extensionPreview(workspace: string, page: string): Promise<{ root: string; urlPath: string; early: string } | undefined> {
    const file = path.resolve(workspace, page);
    const setup = await findExtension(workspace, file);
    return (
        setup && {
            root: setup.dir,
            urlPath: `/${path.relative(setup.dir, file).split(path.sep).map(encodeURIComponent).join('/')}`,
            early: extensionShim(setup),
        }
    );
}

const IN_PAGE = String.raw`function (config) {
  if (window.__facExt) return;
  try { if (window.chrome && window.chrome.runtime && window.chrome.runtime.id) return; } catch (e) {}
  var KEY = '__facExt:';
  var load = function (name, fallback) { try { var v = sessionStorage.getItem(KEY + name); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } };
  var save = function (name, value) { try { sessionStorage.setItem(KEY + name, JSON.stringify(value)); } catch (e) {} };
  var clone = function (v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var ID = 'abcdefghijklmnopabcdefghijklmnop';
  var ICON = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 16 16%22%3E%3Crect width=%2216%22 height=%2216%22 rx=%224%22 fill=%22%23888%22/%3E%3C/svg%3E';
  var TAB = { id: 1, windowId: 1, index: 0, active: true, highlighted: true, pinned: false, incognito: false, discarded: false, status: 'complete', url: location.origin + config.sample, title: 'A sample article', favIconUrl: ICON };
  // Tags are spelled from L: a "<body>" written out here was read as the page's body by readDom.
  var L = '<';
  var END = L + '/script>';
  var hub = { events: {}, areas: {} };
  var listeners = function (name) { return hub.events[name] || (hub.events[name] = []); };
  var fire = function (name, args, filter) {
    listeners(name).slice().forEach(function (l) {
      if (filter && !filter(l)) return;
      try { l.fn.apply(null, args); } catch (e) { setTimeout(function () { throw e; }); }
    });
  };
  var event = function (name, win, role) {
    return {
      addListener: function (fn) { if (typeof fn === 'function') listeners(name).push({ fn: fn, win: win, role: role }); },
      removeListener: function (fn) { hub.events[name] = listeners(name).filter(function (l) { return l.fn !== fn; }); },
      hasListener: function (fn) { return listeners(name).some(function (l) { return l.fn === fn; }); },
      hasListeners: function () { return listeners(name).length > 0; }
    };
  };
  var stub = function (name) {
    return new Proxy(function () {}, {
      get: function (_, key) {
        if (typeof key === 'symbol' || key === 'then') return undefined;
        if (key === 'addListener' || key === 'removeListener') return function () {};
        if (key === 'hasListener' || key === 'hasListeners') return function () { return false; };
        return stub(name + '.' + key);
      },
      apply: function (_, __, args) {
        var cb = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : undefined;
        if (cb) { setTimeout(function () { cb(); }); return undefined; }
        return Promise.resolve(undefined);
      }
    });
  };
  var withFallback = function (obj, name) {
    return new Proxy(obj, { get: function (target, key) { return key in target ? target[key] : typeof key === 'symbol' ? undefined : stub(name + '.' + String(key)); } });
  };
  // Storage, kept for this browser session so a page that reloads still finds what was saved.
  ['local', 'sync', 'session', 'managed'].forEach(function (area) { hub.areas[area] = load('area:' + area, {}); });
  var pick = function (all, keys) {
    var out = {};
    if (keys === null || keys === undefined) return clone(all);
    if (typeof keys === 'string') keys = [keys];
    if (Array.isArray(keys)) { keys.forEach(function (k) { if (k in all) out[k] = clone(all[k]); }); return out; }
    Object.keys(keys).forEach(function (k) { out[k] = k in all ? clone(all[k]) : keys[k]; });
    return out;
  };
  var changed = function (area, changes) {
    save('area:' + area, hub.areas[area]);
    if (!Object.keys(changes).length) return;
    fire('storage.onChanged', [clone(changes), area]);
    fire('storage.' + area + '.onChanged', [clone(changes)]);
  };
  var setItems = function (area, items) {
    var all = hub.areas[area], changes = {};
    Object.keys(items || {}).forEach(function (k) {
      var value = clone(items[k]);
      if (value === undefined) return;
      changes[k] = k in all ? { oldValue: all[k], newValue: value } : { newValue: value };
      all[k] = value;
    });
    changed(area, changes);
  };
  var removeItems = function (area, keys) {
    var all = hub.areas[area], changes = {};
    (typeof keys === 'string' ? [keys] : keys || []).forEach(function (k) { if (k in all) { changes[k] = { oldValue: all[k] }; delete all[k]; } });
    changed(area, changes);
  };
  // Messages, delivered as the browser does: never back to the frame that sent them; runtime messages to the
  // extension's own pages and its background, tab messages to the content scripts.
  var dispatch = function (targets, message, sender) {
    if (!targets.length) return Promise.reject(new Error('Could not establish connection. Receiving end does not exist.'));
    return new Promise(function (resolve) {
      var settled = false, later = false;
      var respond = function (value) { if (!settled) { settled = true; resolve(clone(value)); } };
      targets.forEach(function (l) {
        var out;
        try { out = l.fn(clone(message), sender, respond); } catch (e) { setTimeout(function () { throw e; }); }
        if (out === true) later = true;
        else if (out && typeof out.then === 'function') { later = true; out.then(respond, function () { respond(undefined); }); }
      });
      if (!later) respond(undefined);
    });
  };
  var frames = {};
  var frame = function (role, html, src) {
    var f = document.createElement('iframe');
    f.setAttribute('aria-hidden', 'true');
    f.setAttribute('tabindex', '-1');
    f.setAttribute('data-fac-preview', role);
    f.style.cssText = 'display:none !important';
    var done = new Promise(function (resolve) {
      f.addEventListener('load', function () { resolve(f); }, { once: true });
      setTimeout(function () { resolve(f); }, 5000);
    });
    if (src) f.src = src; else f.srcdoc = html;
    (document.documentElement || document).appendChild(f);
    frames[role] = f;
    return done;
  };
  var tags = function (files, module) { return files.map(function (src) { return L + 'script' + (module ? ' type="module"' : '') + ' src="' + src.replace(/"/g, '&quot;') + '">' + END; }).join(''); };
  var ready;
  var install = function (win, role) {
    var page = role === 'page';
    var chrome;
    var call = function (fn) {
      return function () {
        var args = Array.prototype.slice.call(arguments);
        var cb = typeof args[args.length - 1] === 'function' ? args.pop() : undefined;
        var p = (page ? ready : Promise.resolve()).then(function () { return fn.apply(null, args); });
        if (!cb) return p;
        p.then(function (v) { cb(v); }, function (e) {
          chrome.runtime.lastError = { message: String((e && e.message) || e) };
          try { cb(); } finally { chrome.runtime.lastError = undefined; }
        });
        return undefined;
      };
    };
    var sender = function () {
      return role === 'content' ? { id: ID, url: TAB.url, origin: 'https://example.com', tab: clone(TAB), frameId: 0 } : { id: ID, url: win.location.href, origin: win.location.origin };
    };
    var area = function (name) {
      return withFallback({
        get: call(function (keys) { return pick(hub.areas[name], keys); }),
        set: call(function (items) { setItems(name, items); }),
        remove: call(function (keys) { removeItems(name, keys); }),
        clear: call(function () { removeItems(name, Object.keys(hub.areas[name])); }),
        getBytesInUse: call(function (keys) { return JSON.stringify(pick(hub.areas[name], keys)).length; }),
        getKeys: call(function () { return Object.keys(hub.areas[name]); }),
        setAccessLevel: call(function () {}),
        onChanged: event('storage.' + name + '.onChanged', win, role),
        QUOTA_BYTES: name === 'sync' ? 102400 : 10485760
      }, 'chrome.storage.' + name);
    };
    var tabWindow = function () { return frames.content && frames.content.contentWindow; };
    var runtime = withFallback({
      id: ID,
      lastError: undefined,
      getURL: function (p) { return new URL(String(p || '').replace(/^\/+/, ''), win.location.origin + '/').href; },
      getManifest: function () { return clone(config.manifest); },
      sendMessage: call(function () {
        var args = Array.prototype.slice.call(arguments);
        var message = typeof args[0] === 'string' && args.length > 1 ? args[1] : args[0];
        return dispatch(listeners('runtime.onMessage').filter(function (l) { return l.role !== 'content' && l.win !== win; }), message, sender());
      }),
      onMessage: event('runtime.onMessage', win, role),
      onMessageExternal: event('runtime.onMessageExternal', win, role),
      onInstalled: event('runtime.onInstalled', win, role),
      onStartup: event('runtime.onStartup', win, role),
      onSuspend: event('runtime.onSuspend', win, role),
      onConnect: event('runtime.onConnect', win, role),
      // Opened as the browser opens them, in a window of their own (the press test counts a window opened as working).
      openOptionsPage: call(function () {
        var options = config.manifest.options_ui && config.manifest.options_ui.page || config.manifest.options_page;
        if (options) win.open(runtime.getURL(options), '_blank');
      }),
      setUninstallURL: call(function () {}),
      getPlatformInfo: call(function () { return { os: 'win', arch: 'x86-64', nacl_arch: 'x86-64' }; }),
      getContexts: call(function () { return []; }),
      reload: function () {}
    }, 'chrome.runtime');
    var storage = withFallback({
      local: area('local'), sync: area('sync'), session: area('session'), managed: area('managed'),
      onChanged: event('storage.onChanged', win, role)
    }, 'chrome.storage');
    var tabs = withFallback({
      TAB_ID_NONE: -1,
      query: call(function () { return [clone(TAB)]; }),
      get: call(function () { return clone(TAB); }),
      getCurrent: call(function () { return undefined; }),
      create: call(function (props) {
        if (props && props.url) win.open(String(props.url), '_blank');
        return Object.assign(clone(TAB), { id: 2, index: 1, active: !props || props.active !== false }, props && props.url ? { url: String(props.url), title: String(props.url) } : {}); }),
      update: call(function (id, props) { return Object.assign(clone(TAB), typeof id === 'object' ? id : props || {}); }),
      remove: call(function () {}),
      reload: call(function () {}),
      captureVisibleTab: call(function () { return ICON; }),
      sendMessage: call(function (tabId, message) {
        return dispatch(listeners('runtime.onMessage').filter(function (l) { return l.role === 'content'; }), message, { id: ID, url: win.location.href, origin: win.location.origin });
      }),
      onUpdated: event('tabs.onUpdated', win, role),
      onActivated: event('tabs.onActivated', win, role),
      onCreated: event('tabs.onCreated', win, role),
      onRemoved: event('tabs.onRemoved', win, role)
    }, 'chrome.tabs');
    var scripting = withFallback({
      executeScript: call(function (details) {
        details = details || {};
        var tw = tabWindow();
        // Files run in the tab one after another; as in the browser, the result is the last file's last value.
        if (details.files && tw) {
          return details.files.reduce(function (before, file) {
            return before.then(function () {
              return fetch('/' + String(file).replace(/^\/+/, '')).then(function (r) { return r.text(); }).then(function (code) { return (0, tw.eval)(code); });
            });
          }, Promise.resolve()).then(function (v) { var c = clone(v); return [{ frameId: 0, documentId: 'sample', result: c === undefined ? null : c }]; });
        }
        var fn = details.func || details.function;
        if (!fn || !tw) return [{ frameId: 0, documentId: 'sample', result: null }];
        var out = (0, tw.eval)('(' + String(fn) + ')').apply(null, clone(details.args || []));
        return Promise.resolve(out).then(function (v) { var c = clone(v); return [{ frameId: 0, documentId: 'sample', result: c === undefined ? null : c }]; });
      }),
      insertCSS: call(function () {}),
      removeCSS: call(function () {}),
      registerContentScripts: call(function () {}),
      unregisterContentScripts: call(function () {}),
      getRegisteredContentScripts: call(function () { return []; })
    }, 'chrome.scripting');
    var i18n = withFallback({
      getMessage: function (name, subs) {
        var entry = config.messages[name] || config.messages[String(name).toLowerCase()];
        var text = entry && entry.message ? String(entry.message) : '';
        var list = subs === undefined ? [] : Array.isArray(subs) ? subs : [subs];
        return text.replace(/\$(\d)/g, function (_, n) { return list[Number(n) - 1] === undefined ? '' : String(list[Number(n) - 1]); });
      },
      getUILanguage: function () { return 'en-US'; },
      getAcceptLanguages: call(function () { return ['en-US', 'en']; })
    }, 'chrome.i18n');
    var permissions = withFallback({
      contains: call(function () { return true; }),
      request: call(function () { return true; }),
      remove: call(function () { return true; }),
      getAll: call(function () { return { permissions: clone(config.manifest.permissions || []), origins: clone(config.manifest.host_permissions || []) }; }),
      onAdded: event('permissions.onAdded', win, role),
      onRemoved: event('permissions.onRemoved', win, role)
    }, 'chrome.permissions');
    chrome = withFallback({ runtime: runtime, storage: storage, tabs: tabs, scripting: scripting, i18n: i18n, permissions: permissions }, 'chrome');
    try { Object.defineProperty(win, 'chrome', { value: chrome, configurable: true, writable: true }); } catch (e) { win.chrome = chrome; }
    try { Object.defineProperty(win, 'browser', { value: chrome, configurable: true, writable: true }); } catch (e) {}
    if (role === 'background') {
      win.importScripts = function () {
        Array.prototype.slice.call(arguments).forEach(function (src) {
          var x = new win.XMLHttpRequest();
          x.open('GET', src, false);
          x.send();
          (0, win.eval)(x.responseText);
        });
      };
      if (!('clients' in win)) win.clients = stub('clients');
      if (!('registration' in win)) win.registration = stub('registration');
      win.skipWaiting = function () { return Promise.resolve(); };
    }
  };
  window.__facExt = { install: install };
  install(window, 'page');
  var opening = function (role, title, body) {
    return L + '!doctype html>' + L + 'html>' + L + 'head>' + L + 'meta charset="utf-8">' + L + 'title>' + title + L + '/title>' +
      L + 'script>parent.__facExt.install(window, "' + role + '")' + END + L + '/head>' + L + 'body>' + body;
  };
  var closing = L + '/body>' + L + '/html>';
  var background = config.background.length
    ? frame('background', opening('background', 'Background', '') + tags(config.background, config.module) + closing)
    : Promise.resolve();
  var content = frame('content', '', config.sample + '?s=' + encodeURIComponent(config.content.join(',')));
  ready = Promise.all([background, content]).then(function () {
    if (!load('installed', false)) {
      save('installed', true);
      fire('runtime.onInstalled', [{ reason: 'install' }], function (l) { return l.role === 'background'; });
    }
    return wait(60);
  });
}`;
