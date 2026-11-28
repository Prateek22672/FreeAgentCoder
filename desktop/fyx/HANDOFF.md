# Fyx — Handoff

A standalone pick‑up guide: enough to understand, run, debug and change Fyx
without any prior context. Read `ARCHITECTURE.md` alongside it for the enduring
system design; this file is **state + open problems + how‑to**.

- **App:** `desktop/fyx` (Electron 45.2.1, koffi 2.16.3).
- **Version:** 0.8.42. **Branch:** `capture-protect` (local only, not pushed).
- **Installed on this machine:** 0.8.42, swapped into
  `%LOCALAPPDATA%\Programs\fyx-desktop\resources\app.asar`; the previous build
  (0.8.41) is kept beside it as `app.asar.old` for rollback.
- **Unit tests:** 226 passing (`npm test`).

---

## 1. System architecture & module design (quick map)

Full detail in `ARCHITECTURE.md`. The short version:

- One **main process** (`main.js`) owns four windows: `win` (the card + the
  Ctrl+Alt+Space bar), `widget` (desktop widget, behind apps), `floater` (the
  floating button/island, over apps), `captureWin` (screen‑region picker).
- `win` and `widget` load the **same page** `ui/index.html`; it branches on
  `IS_WIDGET`. All screen logic is in `ui/app.js`, drawn by **FyxOS**
  (`ui/os.js`). The renderer reaches main only through `window.fyx.*`
  (`preload.js`), an allow‑list.
- Native Windows behaviour is in `lib/desk.js` (koffi). Pure logic that can be
  unit‑tested is split out: `lib/capture.js`, `lib/passive.js`, `ui/passive.js`,
  `lib/today.js`, `lib/moments.js`, etc.
- **Beside VS Code:** the extension (`freeagentcoder/src/fyx/*`) and Fyx share
  files under `~/.freeagentcoder/` — `live/` (what each window's agent is doing),
  `inbox/` (Fyx's commands to the extension), `asks/` ("Ask Fyx" text, signed
  with `link.key`). The companion orb is this app run with `--companion`.

Beside‑VS‑Code paths in one line each:
- **Companion orb** — `--companion` launch; one orb beside VS Code; quits with it.
- **Ask Fyx handoff** — `askInVsCode()` (main.js) → extension opens its own input
  box → text to `asks/` (HMAC with `link.key`) → `pickUpAsks()` answers in the bar.
- **Agent pill** — read from `live/` via `lib/live.js`; Allow/Deny back via `inbox/`.

---

## 2. Current state & work completed

### 0.8.41 — the bar types without stealing focus
Opening or clicking the bar no longer activates Fyx; your app keeps the Windows
foreground. A `WH_KEYBOARD_LL` hook (`lib/desk.js` `keyboardHook`) routes keys to
the bar's box (`ui/passive.js` model), held **only while the bar is open**.
`setFocusable(false)` is applied **only while the window is hidden**. Ctrl+V
reads the clipboard *after* the hook returns and **awaits** it (Electron 45's
`clipboard.readText()` is async — treating it as a string silently pasted
nothing). A `WH_MOUSE_LL` hook ends capture the instant you click another app, so
paste works everywhere again. Verified live (focus/paste on four window states).

### 0.8.42 — kept out of screenshots, recordings and sharing
The bar+cards (`win`) and the floating button (`floater`) ask Windows to leave
them out of every capture (`setContentProtection` → `WDA_EXCLUDEFROMCAPTURE`),
re‑applied whenever a window is made. The desktop widget is **not** protected
(it's behind apps by design). Setting "Exclude Fyx from screenshots and screen
recordings" in Settings → Basics, default on, saved in `desktop.json`; the status
line is **read back from Windows** (`GetWindowDisplayAffinity`), so a failure
can't read as success. Tray gained **Hide now / Hide for 2 hours / Hide until I
turn it back on** (separate from capture). Pure logic in `lib/capture.js`.
Verified live out of GDI, Desktop Duplication, Windows Graphics Capture and
Chromium captures, with magenta‑backdrop evidence crops.

### This session's polish
1. **Two render‑crash guards** (`ui/app.js`): the quick‑chip handler and the
   voice‑result path set the ask box's `.value` without checking the box is on
   the current view. On a view without it (a minimised widget) they threw and
   broke the render. Both now check first; the normal path is unchanged. This is
   the general bug class — **always null‑check `getElementById(...)` before use.**
2. **A layout‑agnostic view sweep** (`test/passive-run.js`, part `views`): opens
   Today, the bar, Settings, Mail and the widget and records anything that
   throws, logs a console error, or draws nothing. It makes **no assumption about
   the UI's shape**, so it survives redesigns. All five views pass clean, which
   is how we know the desktop side is healthy.
3. The `--passive-test` hook (`main.js`) now also exposes `today`,
   `createWidget`, `destroyWidget`, the `widget` and `widgetReady` for the sweep.

### 0.8.43 — seen over anything, says hello, comes with VS Code (28 Nov)
1. **Contrast** (`lib/contrast.js`, pure, `test/contrast.test.js`): every 2 s while
   the button or island rests, `followContrast()` reads screen pixels just
   outside it (`desk.screenColors` → GDI `GetPixel`; Fyx is excluded from
   captures, so it reads what is *behind* it) and sends `fyx:floatContrast`
   `{mode: dark|light|color, line, edge}`. `ui/float.css` uses `--fc-line`
   (resting line, button ring) and `--fc-edge` (capsule hairline). Live check:
   test part **`contrast`** (`test/contrast-backdrop.ps1`, topmost, never takes
   the keyboard) — 8/8 pass: black/near‑black → light, white → dark, blue → gold.
2. **Island findability**: resting line 88×8 (was 64×6); the pointer area round a
   resting line is ≥160 px wide (`followPointer`); on first load the island opens
   5.5 s with "Fyx is here" (`islandPeeked`).
3. **Greeting when VS Code opens**: `greetNewWindows()` in `followAgent` — a new
   `live/` window (or, on Fyx's first read, a focused one) → "FreeAgentCoder is
   ready" on the island (`islandReply`) or slid out of the button
   (`floatFlash.kind = 'hello'`; a press opens the ask bar).
4. **Portable build + fixed public names**: `package.json` win targets
   `nsis` + `portable` (`Fyx-Companion-<ver>.exe`); `publish-update.js` also
   uploads `Fyx-Setup.exe` and `Fyx-Companion.exe` to the `fyx-updates` release —
   FreeAgentCoder 0.7.0's Get Fyx / Try it beside VS Code point there.
The extension side (FreeAgentCoder repo, not here): it **starts the installed Fyx
with VS Code** when not running (`startFyxWithVSCode`, setting
`freeagentcoder.fyxWithVSCode`), and the panel has its own **Fyx island**
(`src/webview/app/fyxIsland.ts`) for everyone, no install needed.

Recent commits on `capture-protect`:
`70ba979` greeting on a new VS Code window · `5c1d189` 0.8.43 version ·
`291f350`/`f963024` contrast test + peek · `2967bca` contrast + island size ·
`176bb28` portable + fixed names · `8428a74` view sweep + guards · `c015a86`
0.8.42 capture · `601e7ef` 0.8.41 paste/focus. All under the owner's name, none
pushed.

---

## 3. Known failures & root causes

### A. The old UI harness (`test/ui-run.js`) stops after 3 views
**Symptom:** `npm run test:ui` reports `{"pressed":6,"views":3,…,"problems":["…
Cannot set properties of null (setting 'value') (widget)", "… Script failed to
execute … (the test itself)"]}` and stops.

**Root cause — the harness assumes the *old* widget layout:**
- At `test/ui-run.js` ~L540–555 it expects the widget to contain a bento stack
  with id **`#ostack`** and the cards **`['now','mail','next','projects']`**, and
  an **always‑present `#ask` box**, then does
  `document.getElementById('ask').value = 'half a thought'`.
- The current widget (redesigned, 0.8.2x) has **no `#ostack`** (it uses `.bgrid`
  + the `stack.js` stacks) and, at Medium/Large sizes, the **ask box lives behind
  the "Ask" sheet** (`askSheet()` in `ui/app.js` ~L1221) — so `#ask` is **not in
  the DOM** until you open that sheet. `getElementById('ask')` is `null`, and
  `null.value = …` throws, which aborts the whole run.

**This is not a product bug** — the app is fine (the view sweep confirms every
view renders clean). It is **selector fragility in the test**: it hard‑codes ids
and a card list from a UI that changed.

**How to avoid this class of fragility:**
- Don't assume an element exists — check first, or `?.`.
- Don't assert a fixed list of tiles/cards; assert *behaviour* (a box exists
  *when it should*, buttons are pressable, nothing throws).
- Prefer the **layout‑agnostic** approach (`views` part): "open it, press things,
  did anything throw / blank out?" over "is tile #3 exactly 'projects'?".
- Open the sheet/box first if you need it (`data-act="…"` to reveal `#ask`),
  rather than reaching for an id that may be hidden.

### B. Crash code on quit — `0xC0000409` (pre‑existing)
Fyx exits with `0xC0000409` (STATUS_STACK_BUFFER_OVERRUN / fast‑fail) on quit.
**Verified pre‑existing:** 0.8.40 — before any of the hooks — exits the same way,
with no keyboard hook ever installed. So it is **not** caused by the passive/
capture work; it looks like Electron/native teardown, not Fyx logic. Invisible to
users (the app just closes) but worth chasing for a clean exit and reliable
self‑update swaps. Not yet diagnosed to a root cause.

---

## 4. Step‑by‑step execution & maintenance

### Run and test
```
cd desktop/fyx
npm install            # once
npm start              # the real app, your data
npm run demo           # the same, sample data
npm test               # the unit suite (node --test) — 226 tests
npm run test:ui        # the OLD harness (currently stale, see §3A)
```

### The live harness (what we actually use now)
`scripts/passive-test.js` runs the real app in an **isolated test home** and drives
it. Parts:
- **`views`** — the layout‑agnostic view sweep (no synthetic input, safe anytime).
- **`focus`, `paste`** — the non‑activating bar and clipboard (0.8.41).
- **`capture`, `capture-restart`** — capture protection (0.8.42), magenta backdrop.
- **`hide`, `hide-restart`, `hide-restart2`, `hide-restart3`** — the tray hide
  actions across real restarts.
- **`main`, `ends`, `kill`** — the full acceptance set + crash/kill lifecycle.

Run one or more parts:
```
# fast, for the view sweep (no need to be idle):
FYX_PASSIVE_IDLE_MS=1500 FYX_PASSIVE_IGNORE_MEDIA=1 \
  node scripts/passive-test.js /tmp/out.json views

# the full live set (sends real keystrokes → needs the desktop idle):
node scripts/passive-test.js /tmp/out.json focus,paste,capture,hide
```
The results land in the JSON you pass; evidence crops (capture) land in a folder
beside it. **Env knobs:** `FYX_PASSIVE_IDLE_MS` (how long to wait for an idle
desktop before sending synthetic input; default 30000), `FYX_PASSIVE_IGNORE_MEDIA=1`
(don't wait for playback to stop). Synthetic‑input parts need the machine idle so
the test's keys/clicks don't collide with yours; the `views` part does not.

**Test‑home gotcha:** a test `desktop.json` MUST carry `settingsVersion: 11`.
Without it, `prepare()` runs old migrations that reset `setupDone`, the first‑run
setup card covers everything, and the floating button never appears.

### Build and swap onto the installed app
```
npx electron-builder --win --x64 --dir           # → out/win-unpacked
# stop Fyx first (tray → Quit, or taskkill /IM Fyx.exe /F)
# then, keeping a rollback:
copy  resources\app.asar  resources\app.asar.old
copy  out\win-unpacked\resources\app.asar  %LOCALAPPDATA%\Programs\fyx-desktop\resources\app.asar
# start Fyx again; confirm the version in Settings or ~/.freeagentcoder/fyx-log.txt ("started 0.8.xx")
```
Bump the version in `package.json` with a tool that writes **no BOM** (a BOM
breaks the build). Don't use PowerShell `Set-Content` for it.

### To modernise the old harness (`test/ui-run.js`) — prioritised fix plan
1. ✅ **Done:** render‑crash guards (§2.1) and the layout‑agnostic `views` sweep
   (§2.2).
2. **Widget section** (`test/ui-run.js` ~L540–560): drop the `#ostack` /
   `['now','mail','next','projects']` assertions and the unconditional
   `#ask.value`. Instead: enumerate the widget's actual buttons
   (`#content button`), click each, and after each check *nothing threw and the
   page still rendered* — i.e. generalise it the way the `views` part works, but
   pressing buttons too. Reveal `#ask` by clicking the "Ask" affordance before
   typing.
3. **Mail/tiles**: same treatment wherever it asserts a fixed tile set.
4. **Page errors / focus leaks**: the harness already `watch()`es console errors
   and checks the keyboard didn't leak to the desktop — keep those; they're the
   valuable part.
5. **Beside‑VS‑Code**: with the 0.7.0 extension installed, verify the Ask‑Fyx
   handoff and the agent pill live (`scripts/e2e-vscode.js` is the starting
   point).
6. **Optional:** chase the `0xC0000409` quit crash (§3B).

---

## 5. Developer reference & methodologies

### Coding patterns / rules (each cost a real bug)
- **One global scope across `ui/*.js`.** `app.js`, `os.js`, `stack.js`,
  `parts.js`, `passive.js` share globals. **Never reuse a function name** across
  them — a duplicate silently overrides (a second `ring()` once broke the Today
  progress ring; fixed by renaming to `pillRing`).
- **Null‑check the DOM.** `const el = document.getElementById('x'); if (el) …`.
  Views differ by mode and size; an element on one view is absent on another.
- **`setFocusable` only while the window is hidden** (Electron moves focus if
  called on a visible window — this caused focus jumps historically).
- **`clipboard.readText()` is async in Electron 45** — always `await` it.
- **Capture affinity applies only to visible windows** (Chromium sets it on
  show); read the truth with `GetWindowDisplayAffinity`, don't trust
  `isContentProtected()`.
- **Backslash hazard:** any text containing a backslash (Windows paths, regex
  `\n`, `\b`) must be written with the Write/Edit tools, **never** through a shell
  heredoc or an inline string in a shell command — the shell eats the escapes
  (`\b` became a 0x08 byte; a regex got a real CR/LF). After any such edit, read
  the changed lines back / scan for stray control chars.
- **No BOM in `package.json`** (breaks the build); test homes need
  `settingsVersion: 11` (see §4).
- **New runtime scripts go in `lib/`** and are copied out at runtime — the
  packaged `files` list is tiny, so a script elsewhere won't ship.
- **Commits under the owner's name only; never a Claude co‑author line.**

### Debugging workflow
1. Reproduce with the **`views` sweep** first — it tells you if a view throws at
   all, without touching your real setup.
2. Read **`~/.freeagentcoder/fyx-log.txt`** (last 300 lines; button names and
   errors, never your words/to‑dos). In a test run it's under `FYX_TEST_HOME`.
3. `node --check <file>` after every edit; run `npm test` before building.
4. For anything that sends real keystrokes/clicks, use `FYX_TEST_HOME` + the
   harness so your own windows and clipboard are never touched. The harness
   saves and restores the clipboard and only sends input while a test window is
   in front.
5. For native/window issues, `lib/desk.js` has small readers you can call from a
   one‑off Electron script (`displayAffinity`, `foreground`, `remoteSession`,
   the hook counters).

### Architectural rules to honour when changing features
- The **bar never takes OS focus** on Windows; the **widget never floats over
  apps** (only the button/companion do); **mail text and to‑dos never reach any
  AI**; **Fyx never runs an invented command**. (See `ARCHITECTURE.md` §6.)
- Keep **pure logic out of `main.js`/`app.js`** and in a `lib/` (or `ui/`) module
  with a unit test — that's why `capture.js`, `passive.js`, `today.js`,
  `moments.js` exist and are tested while the windowing stays thin.
- Prefer **reading state back from the OS** over trusting an Electron getter when
  the two can disagree (capture affinity, foreground window).
