'use strict';

// The card's only way out of its page: named actions, each checked in main.js.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fyx', {
    onOpen: (fn) => ipcRenderer.on('fyx:open', (_e, payload) => fn(payload)),
    onBlur: (fn) => ipcRenderer.on('fyx:blur', () => fn()),
    onWake: (fn) => ipcRenderer.on('fyx:wake', (_e, event) => fn(event)),
    onToast: (fn) => ipcRenderer.on('fyx:toast', (_e, toast) => fn(toast)),
    onRefresh: (fn) => ipcRenderer.on('fyx:refresh', () => fn()),
    onCapture: (fn) => ipcRenderer.on('fyx:capture', (_e, payload) => fn(payload)),
    capture: () => ipcRenderer.invoke('fyx:capture'),
    captured: (rect) => ipcRenderer.send('fyx:captured', rect),
    sendShot: (shot) => ipcRenderer.invoke('fyx:sendShot', shot),
    doTodo: (id) => ipcRenderer.invoke('fyx:doTodo', id),
    pinTodo: (id) => ipcRenderer.invoke('fyx:pinTodo', id),
    notify: (title, body) => ipcRenderer.send('fyx:notify', { title, body }),
    today: () => ipcRenderer.invoke('fyx:today'),
    hide: () => ipcRenderer.send('fyx:hide'),
    resize: (height) => ipcRenderer.send('fyx:resize', height),
    painted: () => ipcRenderer.send('fyx:painted'),
    ask: (text, opts) => ipcRenderer.invoke('fyx:ask', text, opts),
    toggleTodo: (id) => ipcRenderer.invoke('fyx:toggleTodo', id),
    removeTodo: (id) => ipcRenderer.invoke('fyx:removeTodo', id),
    toVsCode: (text, folder) => ipcRenderer.invoke('fyx:toVsCode', { text, folder }),
    openFolder: (folder) => ipcRenderer.invoke('fyx:openFolder', folder),
    settings: () => ipcRenderer.invoke('fyx:settings'),
    saveVoiceKey: (key) => ipcRenderer.invoke('fyx:saveVoiceKey', key),
    saveToggles: (patch) => ipcRenderer.invoke('fyx:saveToggles', patch),
    transcribe: (bytes) => ipcRenderer.invoke('fyx:transcribe', bytes),
    wakeTest: (on) => ipcRenderer.invoke('fyx:wakeTest', on),
    wakeCalibrate: (confidences) => ipcRenderer.invoke('fyx:wakeCalibrate', confidences),
    wakeOff: () => ipcRenderer.invoke('fyx:wakeOff'),
    saveTarget: (target) => ipcRenderer.invoke('fyx:saveTarget', target),
    saveTheme: (theme) => ipcRenderer.invoke('fyx:saveTheme', theme),
    shareKeys: () => ipcRenderer.invoke('fyx:shareKeys'),
    removeOwnKey: () => ipcRenderer.invoke('fyx:removeOwnKey'),
});
