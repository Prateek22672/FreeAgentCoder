'use strict';

/**
 * Your projects and apps (5), your day and routines (8), fixing small breakdowns (9).
 *
 * What these skills use from ctx, beyond README.md's (fs, path, home, dirs, now, run, clipboard, setAside, apply, log).
 * All are optional: a skill without one says plainly what it could not do.
 *
 *   run(file, args, { cwd, timeoutMs })  → { code, stdout, stderr, error?: 'ENOENT'|'TIMEOUT' }
 *                                        Only through commands.js, which allows a fixed list (git read-only subcommands,
 *                                        netstat, tasklist, taskkill /PID n /F, fixed PowerShell scripts, npm install /
 *                                        npm run <script> via node + npm-cli.js, python -m venv / pip install -r).
 *   open(target)                         → { ok, error? }   Opens, never changes a file. target is one of:
 *                                        { kind: 'vscode', folder, files? }  { kind: 'folder', path }  { kind: 'file', path }
 *                                        { kind: 'url', url }  { kind: 'uri', uri: 'ms-settings:…' }  { kind: 'app', name }
 *                                        { kind: 'exe', path }  (main.js: startVsCode, apps.findApp, shell.openPath…)
 *   spawn(file, args, { cwd, onLine(line), onExit({ code, signal, error }) }) → { pid, stop() }   a long-running child
 *   probe(url)                           → { ok, status? }   only http://127.0.0.1 / localhost (live.js refuses others)
 *   alive(pid)                           → boolean
 *   wait(ms)                             → Promise           (tests make it instant)
 *   processes() / ports()                optional caches of probes.processes / probes.ports (same shapes)
 *   projects                             [{ name, folder }] or a function: the folders FreeAgentCoder worked in
 *   projectRoots                         folders to look one level inside for projects (e.g. C:\My Projects)
 *   appData                              %APPDATA% (VS Code's data); env (PATH, APPDATA, LOCALAPPDATA, TEMP, USERPROFILE)
 *   recentDir                            %APPDATA%\Microsoft\Windows\Recent
 *   hasVsCode                            boolean, when main.js knows (else: VS Code has kept data here)
 *   todos()                              [{ text, done, doneAt? }]   Fyx's to-do list
 *   routines                             { list(): Routine[], save(routine) }   kept by main.js in settings
 *   startApps                            Get-StartApps list (or a function), to check app names in a routine
 *   keepers                              { add(keeper) }: main.js keeps running keepers so "stop keeping it" works
 *   os                                   node:os (free and total memory, cores); tests fake it
 *   walkMs                               time limit for the disk walk (default 8000)
 *   pid, sessionId                       this app's own process and Windows session (default: process.pid)
 *
 * live.js has the real run / spawn / probe / alive for main.js to pass in.
 */

const projects = require('./skills-projects');
const servers = require('./skills-servers');
const day = require('./skills-day');
const fixes = require('./skills-fixes');

const skills = [...projects.skills, ...servers.skills, ...day.skills, ...fixes.skills];

module.exports = skills;
module.exports.skills = skills;
