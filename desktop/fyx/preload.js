'use strict';

// The card's only way out of its page: named actions, each checked in main.js.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fyx', {
    onOpen: (fn) => ipcRenderer.on('fyx:open', (_e, payload) => fn(payload)),
    onBlur: (fn) => ipcRenderer.on('fyx:blur', () => fn()),
    today: () => ipcRenderer.invoke('fyx:today'),
    hide: () => ipcRenderer.send('fyx:hide'),
    resize: (height) => ipcRenderer.send('fyx:resize', height),
    painted: () => ipcRenderer.send('fyx:painted'),
    addTodo: (text) => ipcRenderer.invoke('fyx:addTodo', text),
    toggleTodo: (id) => ipcRenderer.invoke('fyx:toggleTodo', id),
    removeTodo: (id) => ipcRenderer.invoke('fyx:removeTodo', id),
    command: (text, fallback) => ipcRenderer.invoke('fyx:command', text, fallback),
    toVsCode: (text, folder) => ipcRenderer.invoke('fyx:toVsCode', { text, folder }),
    openFolder: (folder) => ipcRenderer.invoke('fyx:openFolder', folder),
    settings: () => ipcRenderer.invoke('fyx:settings'),
    saveVoiceKey: (key) => ipcRenderer.invoke('fyx:saveVoiceKey', key),
    saveToggles: (patch) => ipcRenderer.invoke('fyx:saveToggles', patch),
    transcribe: (bytes) => ipcRenderer.invoke('fyx:transcribe', bytes),
});
