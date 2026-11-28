# Fyx — Architecture

Fyx is a Windows‑first desktop assistant for FreeAgentCoder. It shows what the
coding agent did, takes a line to ask or tell (by text or voice), keeps a small
desktop widget and a floating button, comes to you at useful moments, and reads
your mail locally. It is an Electron app in `desktop/fyx`. This file is the
enduring blueprint; `HANDOFF.md` holds the current state, the open problems and
the how‑to.

Version at time of writing: **0.8.42** (branch `capture-protect`). Electron
**45.2.1**, koffi **2.16.3** (MIT) for the Win32 calls.

---

## 1. Process and window model

One **main process** (`main.js`, ~5.7k lines) owns everything. The renderer runs
as ordinary web pages in BrowserWindows, talking to main only through a small,
allow‑listed bridge in `preload.js`. `contextIsolation` is on and `sandbox` is on;
the renderer has no Node access.

Four windows, all created in `main.js`:

| Window | Created at | Page | What it is |
| --- | --- | --- | --- |
| `win` | `createWindow()` ~L1989 | `ui/index.html` | The one multi‑mode window: the **card** (Today, Settings, Mail, the widget menu) and the **bar** (Ctrl+Alt+Space). Its mode is `winMode`. |
| `widget` | `createWidget()` ~L3352 | `ui/index.html` (`?widget=1`) | The **desktop widget**: owned by the desktop, sits *behind* every app, never floats over them. |
| `floater` | `createFloat()` ~L4143 | `ui/float.html` | The **floating button / island**: over your apps like AssistiveTouch, click‑through except on the button itself. |
| `captureWin` | `startCapture()` ~L1641 | `ui/capture.html` | The **screen‑region picker** for "show it": drag a rectangle to send to FreeAgentCoder. |

`win` and `widget` load the *same page* (`ui/index.html`); the page branches on
`IS_WIDGET = new URLSearchParams(location.search).get('widget') === '1'`. So the
card, the bar and the widget share one renderer codebase (`ui/app.js`).

The **companion orb** (beside VS Code, for people without the full app) is this
same app launched by the extension with `--companion`; `COMPANION` gates its
behaviour in `main.js`.

---

## 2. Directory and file map

```
desktop/fyx/
  main.js            The whole main process: windows, placement, IPC, lifecycle.
  preload.js         The allow-listed window.fyx.* bridge (invoke / send / on).
  package.json       Scripts and deps. "version" is the release number.
  lib/               Pure-ish logic, each file one job (see table below).
  ui/                The renderer: pages, the draw engine, the screens.
  scripts/           Run, build, test harnesses, PowerShell helpers.
  test/              node --test unit tests + the live/UI harnesses.
  README.md          User-facing description.
  ARCHITECTURE.md    This file.
  HANDOFF.md         Current state, open problems, how-to.
```

### `lib/` — one job each (read the file's top comment for the full story)

| File | Job |
| --- | --- |
| `brain.js` | Understands a typed/spoken request → a few safe actions (a model reads it; rules cover the clear cases without one). |
| `commands.js` | What a line means; runs Fyx's own small jobs (to-do, open a project, web search). |
| `agent.js` | How Fyx *acts* carefully: confirm it was asked, say what it will do, wait for a yes when it matters. |
| `decide.js` | What matters now: what goes on top of the stack, what Fyx says, the one thing it suggests. |
| `today.js` | What the card/widget shows when the laptop opens (greeting, what finished, a paused task, to-dos). |
| `stack.js`* | (ui) Every widget slot is a stack: one on top, the rest peeking behind. |
| `moments.js` | Fyx coming to you at points of the day (before/at/after an event, deadlines) instead of waiting to be opened. |
| `jobs.js` | Fyx's daily jobs — doing things for you each day, not just showing things. |
| `whatsOn.js` | Answers "which exam today?", "anything tomorrow?" from dates in your mail/notes, locally. |
| `mail.js` | Reads Gmail over IMAP with an App Password; starts a message. Never sends mail text to any AI. |
| `mailSense.js` | What matters in the mail, worked out on-device (no AI), so mail text stays local. |
| `mailTeach.js` | What you taught Fyx about mail, by sender **and** topic. |
| `notForMe.js` | "That exam isn't mine" → removes that mail from the widget, decided on-device. |
| `voice.js` | On-device speech (Kokoro, open weights) so nothing leaves the laptop. |
| `say.js` | Turns text into the sounds Kokoro reads (phonemes via eSpeak), fixes mispronounced names. |
| `cloud-voice.js` | Optional online voices (Groq Orpheus, Gemini TTS) with the person's own keys. |
| `keys.js` | The person's Groq/Gemini keys, shared from FreeAgentCoder after they allow it. |
| `live.js` | Reads what each VS Code window's agent is doing (one file per window). |
| `inbox.js` | Everything Fyx asks of FreeAgentCoder (Allow/Deny/Stop/new task), written to a folder the extension watches — no `vscode://` prompt. |
| `today.js` / `greet.js` | The day's summary and the greeting lines. |
| `todoWhen.js` | Parses "call Maya tomorrow 5pm" → a to-do with a due time and reminder. |
| `desk.js` | **The Win32 layer** (koffi): keep the widget on the desktop, window placement, foreground, the keyboard/mouse hooks, display affinity for capture. |
| `place.js` / `float.js` | Where the widget / floating button sit (icon grid, edges, tucking). |
| `capture.js` | Keep Fyx out of screenshots/recordings/sharing while it stays on screen (0.8.42). |
| `passive.js` | Route keys to the bar's box without taking focus (0.8.41). |
| `wallColors.js` | Colours taken from the wallpaper so Fyx looks made for the desktop. |
| `update.js` | Self-update, signature-checked, nothing to download by hand. |
| `log.js` | A short local log (`~/.freeagentcoder/fyx-log.txt`, last 300 lines). |
| `media.js` | What's playing, for the island's mini media controls. |
| `apps.js` | Open an app by what people call it ("file explorer", "vs code"). |

`*stack.js` lives in `ui/`, not `lib/` — listed here because it's core to the widget.

### `ui/` — the renderer

| File | Role |
| --- | --- |
| `index.html` | The card/bar/widget page. Loads, in order: `parts.js`, `os.js`, `hello-kit.js`, `stack.js`, `passive.js`, `app.js`. |
| `app.js` | **The screen logic**: the `state` object, `render()`, every view (card, bar, widget, settings, mail, agent, moments), and all click/key handling. The biggest renderer file. |
| `os.js` | **FyxOS**: the draw engine. `draw()` changes only what changed (keeps scroll, typing, animations); `change()` carries one screen into another; `fit()` shrinks text a touch before dropping a row. Nothing here comes from outside. |
| `stack.js` | The stack widget: one card on top, the rest behind, scroll/swipe to move. Global functions — names must stay unique across ui scripts. |
| `parts.js` | Themes and shared pieces (Classic / Studio / Night, tiles, icons). |
| `hello-kit.js` | 500+ greeting lines, picked for the moment, none repeated until the rest have shown. |
| `passive.js` | The bar's own text‑box model while typing arrives without focus (insert, caret, select‑all, undo, word moves). Pure, unit‑tested. |
| `float.js` | The floating button/island page: button, island, media controls, tucking. |
| `float.html` / `float.css` | The floater page + styles. |
| `capture.html` / `capture.js` / `capture.css` | The screen‑region picker. |
| `app.css` | All the card/bar/widget styles. |

Rule that matters: **`stack.js`, `parts.js`, `os.js`, `passive.js` and `app.js`
share one global scope.** A function defined in two of them silently overrides.
Never reuse a function name across them (this caused a real bug: a second
`ring()` broke the Today progress ring; it was renamed `pillRing`).

---

## 3. Data and IPC

### Files on disk (`~/.freeagentcoder/`, or `FYX_TEST_HOME` in tests)

`main.js` `FILES` (~L59):

| Path | What |
| --- | --- |
| `today.json` | What FreeAgentCoder did; written by the extension after each task. The card/widget read it. |
| `todos.json` | The person's to‑dos. |
| `desktop.json` | Fyx's settings. `settings()` returns defaults merged with this; `saveSettings(patch)` writes it. Carries `settingsVersion` (migrations in `prepare()`). |
| `link.key` | The shared secret between Fyx and the extension. Fyx makes it; the extension reads it to trust commands. |
| `live/` | One file per VS Code window: what its agent is doing (read via `lib/live.js`). |
| `inbox/` | Commands Fyx writes for the extension (Allow/Deny/Stop/new task). |
| `asks/` | "Ask Fyx" text typed into VS Code's own box, HMAC‑signed with `link.key`, picked up by `pickUpAsks()`. |
| `fyx-chat.json` | Saved bar chat. |
| `fyx-jobs.json` / `fyx-usage.json` | Daily‑jobs state / anonymous counts. |
| `fyx-log.txt` | The local log (`lib/log.js`). |
| `shots/` | Screen‑region captures before they go to VS Code. |

### The bridge (`preload.js`)

`window.fyx` exposes exactly these, nothing else:
- **invoke** (request→reply): `fyx:ask`, `fyx:settings`, `fyx:saveLook`,
  `fyx:saveToggles`, `fyx:addTodo`, `fyx:doTodo`, `fyx:mail`, `fyx:capture`,
  `fyx:floatAct`, `fyx:floatSet`, `fyx:speak`, `fyx:getVoice`, `fyx:agentAct`,
  `fyx:job`, `fyx:eventSay`, … (full list in `preload.js`).
- **send** (one‑way to main): e.g. `fyx:passiveCopy`, `fyx:cardKeyboard`,
  `fyx:pillAct`.
- **on** (main→renderer events): `fyx:open` (the big one — opens a view with
  its data), `fyx:passive` / `fyx:passiveKey` (passive typing), `fyx:arrive`,
  `fyx:leave`, `fyx:refresh`, `fyx:toast`, `fyx:summon`, `fyx:agent`, etc.

`fyx:open` is the heart of the renderer: main sends `{ mode, auto, data, … }`,
and `ui/app.js`'s `window.fyx.onOpen(...)` sets `state` and calls `render()`.

---

## 4. The Windows‑native layer (`lib/desk.js`)

All the "how is this even possible on Windows" lives here, via koffi calls into
`user32.dll` / `dwmapi.dll` / `kernel32.dll`. Each is wrapped so a failure never
throws into the app.

- **Widget on the desktop:** owned by the desktop window (`Progman`/`WorkerW`),
  pushed behind apps, refuses to rise (a `WM_WINDOWPOSCHANGING` hook), recreated
  if Explorer restarts. It is the reason Win+D still shows the real desktop.
- **Placement:** read the icon grid, keep clear of icons, find a free spot.
- **Capture protection (0.8.42):** `win.setContentProtection(true)` →
  `WDA_EXCLUDEFROMCAPTURE`. Read back the truth with `GetWindowDisplayAffinity`
  (`displayAffinity()`), because Electron's `isContentProtected()` only repeats
  what it was told. `remoteSession()` detects Remote Desktop (where Windows
  refuses the exclusion). Logic split into `lib/capture.js` (pure, testable).
- **Passive typing (0.8.41):** a `WH_KEYBOARD_LL` hook (`keyboardHook`), a
  `WH_MOUSE_LL` hook (`mouseHook`, to notice a click outside), a foreground
  `SetWinEventHook` (`watchForeground`), `ToUnicodeEx` (`keyText`) for the real
  character in the current layout, and hook‑lifetime counters for the tests.
  See §6.

---

## 5. Beside‑VS‑Code integration

The extension (`freeagentcoder/src/fyx/*.ts`) and Fyx talk only through the files
in §3 — no network, no `vscode://` prompts for ordinary traffic.

- **Live status** (`src/fyx/live.ts` → `live/`, read by `lib/live.js`): each VS
  Code window writes what its agent is doing. Fyx's widget/island/pill shows it
  (`currentTask`, `pickAgent`, `lastWindow`).
- **Ask Fyx handoff:** with "Let me type in the bar" on and VS Code in front,
  Fyx's shortcut doesn't open its own bar; `askInVsCode()` tells the focused VS
  Code window (via `inbox/`) to open its **own** input box (`src/fyx/bar.ts`), so
  VS Code never loses focus. What you type is written to `asks/`, signed with
  `link.key`; Fyx's `pickUpAsks()` reads it and answers in its bar quietly.
- **Agent progress** (the pill/card): driven entirely by `live/`. It asks for
  Allow/Deny before risky steps rather than charging ahead; the answer goes back
  through `inbox/` (`lib/inbox.js` ↔ `src/fyx/inbox.ts`).
- **Companion** (`src/fyx/companion.ts`): for people without the full app, the
  extension launches this same desktop app with `--companion`; it shows a single
  orb beside VS Code and quits with VS Code. It is the *only* Fyx surface allowed
  to float beside an app.
- **Get Fyx / offers** (`src/fyx/offer.ts`, `desktop.ts`, `beta.ts`): the pill's
  "Get Fyx for desktop" reaches VS Code as `get-fyx`, which opens the download.

Extension‑side Fyx modules worth knowing: `bar.ts`, `companion.ts`, `desktop.ts`,
`inbox.ts`, `live.ts`, `offer.ts`, `beta.ts`, `learned.ts`, `plan.ts`,
`provider.ts`.

---

## 6. Key invariants (break these and something breaks)

These are hard‑won; each cost a real bug.

1. **The bar never takes OS focus on Windows.** Opening or clicking the bar must
   not activate Fyx's window — your app keeps the foreground. This rests on
   `setFocusable(false)` applied **only while the window is hidden** (Electron
   moves focus if you call it on a visible window), plus `WS_EX_NOACTIVATE`, plus
   a low‑level keyboard hook that routes keys to the box. Hooks live **only while
   the bar is open** and are released on hide/Escape/click‑outside/another‑app/
   crash/quit.
2. **The widget never floats over apps.** It lives on the desktop, behind apps,
   and minimises in place. Only the floating button and the companion orb go over
   apps.
3. **Mail text and to‑dos never reach any AI.** Mail is read and sorted
   on‑device. Only voice (optionally) leaves, to the person's own key.
4. **Fyx never runs a command it invented.** The model proposes at most a few
   actions; they're checked before anything runs.
5. **Capture protection is read back from Windows, never assumed.** Status in
   Settings = what `GetWindowDisplayAffinity` returns for the on‑screen windows.
6. **Commits are under the owner's name only, never a Claude co‑author line.**

---

## 7. Platform support

- **Windows** is the real target. Everything above works here.
- **Mac** is partial: the native tricks (desktop‑owned widget, non‑activating
  bar, capture affinity, the hooks) are Windows‑only and no‑op or take the normal
  path on Mac. `IS_MAC` guards them. A Mac build renders and runs; the window
  behaviour is plainer.

---

## 8. Build and release

- `npm start` — the real app with your data. `npm run demo` — sample data.
- `npm test` — the unit suite (`node --test`, see `package.json`).
- `npm run dist` — `electron-builder --win --x64` (installer). For a quick swap,
  `npx electron-builder --win --x64 --dir` builds `out/win-unpacked`, and you
  copy `resources/app.asar` over the installed one (keep the old as `.old`).
- Small updates ship by swapping `app.asar`; the packaged `files` list only
  carries a couple of PowerShell scripts, so **new runtime scripts must live in
  `lib/`** and be copied out at runtime (as `media-reader.ps1` does).
- Self‑update: `lib/update.js`, signature‑checked. Publish via
  `scripts/publish-update.js`. The desktop update feed is refreshed by the owner.

See `HANDOFF.md` for the exact commands, the test harnesses, and the open work.
