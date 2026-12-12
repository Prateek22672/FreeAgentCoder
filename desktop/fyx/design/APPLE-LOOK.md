# Fyx: the Apple look (5 Dec 2026)

The owner's ask: the island, the widget, the menu bar and settings should feel like Apple. Today they feel cheap because of mixed colour systems, cramped spacing, pieces stuck to the edges and mismatched symbols. These rules are the source of truth for every Fyx surface. Where code disagrees, the code changes.

**Sources:**
- Apple Human Interface Guidelines, "Color" and "Live Activities". Markdown versions were read on 5 Dec 2026.
- Snapshots of Fyx 0.8.67 (`--snapshot --mode float-island|widget|widget-island`).

## 1. What Apple actually does (verified)

- **The island's background is black and opaque, and apps cannot change it.** HIG, Live Activities: "Live Activities in the Dynamic Island use a black opaque background." "You can't customize background colors for compact, minimal, and expanded presentations."
- **Colour lives in the content, not the container.** "Consider using bold colors for text and objects."
- **A key line, a thin outline, appears around the island on dark backgrounds.** It is tinted to match the content.
- **Even, concentric margins.** "Use even, matching margins between rounded shapes and the edges... Keep content compact and snug within a margin that's concentric to the outer edge."
- **Sizes on iPhone:**
  - compact: 36.67 pt tall;
  - minimal: 36.67 to 45 pt wide;
  - expanded: 371 to 408 pt wide and 84 to 160 pt tall, growing and shrinking with its content;
  - standard margin: 14 pt.

### Apple's system colours today (HIG "Color", current table)

| Name | Dark | Light | Fyx use |
|---|---|---|---|
| Green | `#30D158` | `#34C759` | running, working, success, enough battery |
| Orange | `#FF9230` | `#FF8D28` | needs you (waiting for an OK), timer, microphone listening |
| Red | `#FF4245` | `#FF383C` | failed, error, low battery, delete |
| Blue | `#0091FF` | `#0088FF` | information, links, mail, menu highlight |
| Yellow | `#FFD600` | `#FFCC00` | reminders due today (sparingly) |
| Purple | `#DB34F2` | `#CB30E0` | not used by Fyx |
| Gray | `#8E8E93` | `#8E8E93` | secondary text |

The palette the owner pasted (`#FF9F0A`, `#FF453A`, `#0A84FF`, `#BF5AF2`) is Apple's **older** set. Apple's guide now lists the values above. `#30D158` and `#8E8E93` are unchanged.

## 2. Colour tokens for all Fyx surfaces

```css
/* Dark (island always; widget, menu bar and panels in dark mode) */
--ink: #FFFFFF;            /* primary text */
--ink-2: #8E8E93;          /* secondary text */
--ink-3: #636366;          /* hints, disabled */
--island: #000000;         /* the island: always, never anything else */
--surface: #1C1C1E;        /* widget body, panels, menus (solid) */
--surface-2: #2C2C2E;      /* a tile or row inside a surface */
--sep: rgba(255,255,255,.10);
--keyline: rgba(255,255,255,.08);
--green: #30D158; --orange: #FF9230; --red: #FF4245; --blue: #0091FF; --yellow: #FFD600;

/* Light (widget, menu bar and panels in light mode; never the island) */
--ink: #000000; --ink-2: #8E8E93; --ink-3: #C7C7CC;
--surface: #FFFFFF; --surface-2: #F2F2F7;
--sep: rgba(0,0,0,.10);
--green: #34C759; --orange: #FF8D28; --red: #FF383C; --blue: #0088FF; --yellow: #FFCC00;
```

**Rules:**
1. **The island container is `#000000`, always, in every theme.** No grey pills (`#111214`, `#17171c`, `#1c1c1e` are not black). No gradients, glow or glass on the container. The key line is `1px solid var(--keyline)`. When something is live, it takes the state colour at 35%.
2. **One accent per state, used only on small things:** a dot, a ring, a progress line, an icon, a short word. Never on the whole container, and never as a big filled block.
3. **Remove other colour systems from these surfaces:**
   - Material You tonal colours (`#d0bcff`, `--m-*` variables) on the island and widget;
   - pastel tiles (lavender, mint, butter);
   - the indigo tile;
   - cream backgrounds (`#f4f2ee`).

   The "material" colour choice for the island becomes a no-op that maps to this look. Keep the setting key so old settings files load.
4. **The app's own identity colour appears only on its own icon.** That's FreeAgentCoder's orange mark, Fyx's deep-blue mark, or Spotify's artwork. It is never used for state.
5. **Contrast:** primary text on black is 21:1, and `#8E8E93` on black is about 6.2:1, so both pass. Never put grey text straight on the wallpaper: hints live inside a surface.

### Update, 5 Dec evening: the owner wanted it more premium

The owner tested the first pass and called it "not up to mark". These choices now override the parts of sections 2 and 3 they touch.

**Font**
- Fyx carries **Inter 4.1** (variable, SIL OFL; `ui/fonts/inter-variable.woff2`, `ui/fonts/fyx-font.css`). It is the closest free font to SF Pro. Apple's SF Pro may not be shipped in a Windows app.
- Stack: `"Inter", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`, with `font-optical-sizing: auto`.
- Tracking like SF:

  | Size (px) | letter-spacing |
  |---|---|
  | 11 | 0.005em |
  | 12 | 0 |
  | 13 | -0.005em |
  | 15 | -0.011em |
  | 17 | -0.017em |
  | 20 | -0.02em |
  | 28 and up | -0.025em |

- Weights: body 400, list items 500, titles 590 (SF Semibold), headline 600. Never 700+ on the widget.

**Neutrals: Apple's semantic colours, not flat greys**

| Token | Dark | Light |
|---|---|---|
| label | `#FFFFFF` | `#000000` |
| secondaryLabel | `rgba(235,235,245,.60)` | `rgba(60,60,67,.60)` |
| tertiaryLabel | `rgba(235,235,245,.30)` | `rgba(60,60,67,.30)` |
| quaternaryLabel | `rgba(235,235,245,.16)` | `rgba(60,60,67,.18)` |
| fills (`fill` to `fill-4`) | `rgba(120,120,128,.36)`, `.32`, `rgba(118,118,128,.24)`, `.18` | `rgba(120,120,128,.20)`, `.16`, `rgba(118,118,128,.12)`, `.08` |
| separator | `rgba(84,84,88,.60)` | `rgba(60,60,67,.29)` |
| widget tile | `rgba(255,255,255,.06)` on `#1C1C1E` | `#F2F2F7` on `#FFFFFF` |

**Buttons**
- One tinted primary per tile: blue text on `rgba(0,145,255,.18)`.
- Secondary buttons: label on fill-3.
- No white buttons inside tiles.

**Clutter**
- One accent per tile.
- No fake stacked plates.
- Page dots: horizontal, at most 5.

**Island at rest** (the owner, 5 Dec late: "the dynamic island is the beauty")
- Default is the **Dynamic Island**: the floating black pill, 6 px below the top edge (`islandRest: 'island'`; a missing or wrong value means this too).
- Options in Control Centre → Island → At rest: the **MacBook notch** (`'notch'`: flush with the top edge, square top corners with small concave shoulders, 12 px bottom corners, about 190 × 32) and the **thin bar** (`'line'`, 120 × 8).
- Each grows sideways into "wings" when something is live, and drops down when opened.

**Menu bar with the island on**
- The bar is 38 px with the pill (the pill sits centred in it), 32 px with the notch, 28 px with no island.
- Items keep a centre gap clear of the island.
- **The island is never under the bar.** Windows keeps no order among always-on-top windows except the last one raised, so the levels alone do not work. Twice a second `desk.keepUnder` looks up from the island and, if the bar or one of its menus is above it, puts that window just under the island. It never raises the island over other apps. Proven live on 5 Dec: the bar was pushed on top 5 times and was back under within 1 s each time.

### Update, 5 Dec night: the owner's references ("a perfect vibe")

The owner shared: an iPhone Dynamic Island expanded ("Exhale 4:05" with a glow), a black fitness widget grid with one accent colour and huge numerals, iOS widgets (a podcast gradient tile, a music tile, a Stocks list), and macOS desktop widgets. What Fyx takes from them:

- **Open island:** pure `#000`, 36 px corners, 20 px padding. A small secondary line over a 24 px title. Huge tabular numerals (44 px, 600, -0.02em) for a running timer. Three equal 44 px buttons. A soft glow rising from the bottom edge inside the black, coloured by state: orange for a timer, indigo for the agent, blue for mail, green-lime for done or music, red for failed, nearly nothing when idle. Static, with a 0.3 s fade on a change.
- **Widget, two kinds of tile:**
  - **Vibrant gradient hero tiles** (agent, mail, done, failed): like the podcast tile.
  - **Black "sport" tiles** (Today, Focus timer): a tiny uppercase overline in one accent colour (orange), huge tabular numerals ("1/4", "18:23", "25 min"), outline pills ("START", "SEE ALL"), dot rows for progress, and a soft orange glow on the timer. They stay black in light mode too.
- **List cards** (evening wrap, jobs, mail): Stocks rows. A bold first line, a secondary line, a small coloured pill on the right, hairlines between rows.
- **Not built:** charts and week streaks need data the page doesn't get yet. A 7-day streak needs `lib/today.js` to send the last seven days' done counts; each to-do already has `doneAt`.

### Update, 6 Dec (1.0.3): final sizes, glass bar, four widget looks

- **Sizes (owner's final word):**
  - Only 10% smaller than 0.8.69: `SCALE` = `ISLAND_SCALE` = 0.9, `OPEN_SCALE` 1, CSS `--k` 0.9.
  - The resting island always sits in the bar's place, top centre, inside the bar like a MacBook: bar 34 with the island, 29 with the notch, 25 with neither. It sits in the same spot when the bar is off.
  - At rest it shows two small glyphs at its ends, nothing in the middle and no words.
- **Open island (hover):**
  - The card is ~352 × 250 with 28 px corners and a 36 px face.
  - The title is 17 px / 600 on at most 2 lines, cut at whole words, never "…", never clipped.
- **Menu bar = glass from the wallpaper:**
  - The page draws the wallpaper's own top strip, blurred 30 px with saturate 1.6, plus a thin tint. No acrylic.
  - The text colour comes from the strip's luminance: black text above contrast point 0.179, so bright orange gets black; white text below it.
  - Type is Inter 12 px, app name 600, clock 400 with tabular figures.
  - Icons are pixel-grid SF-style SVGs at 1:1.
  - A small dot shows only while the agent works.
  - With "Reduce transparency" (`menubarSolid`) the bar is flat.
- **Wallpaper is read-only (6 Dec incident):**
  - `lib/wall.js` looks for the registry picture, then TranscodedWallpaper, then falls back to plain neutral glass. One try each, never a throw, never black.
  - There is no SystemParametersInfo, no broadcast and nothing sent to Progman or WorkerW. `test/wall.test.js` scans the code for these.
  - Snapshot windows open at -4000,-4000 (`lib/snapwin.js`; `--onscreen` opts out).
- **Widget looks (Control Centre → Widget, live preview cards):**
  - **Fyx:** the default; old classic, studio and night map here.
  - **Apple Glass:** the wallpaper blurred behind the card, with a scrim chosen from its brightness. The text follows Appearance.
  - **Material:** a tonal palette from one seed, either the wallpaper's main colour or a picked one.
  - **Custom:** `widgetCustom {base: dark|light|glass, accent, tile: gradient|solid|black}`.

### Update, 6 Dec (1.0.4 to 1.0.6): Chameleon, apps on the bar, layouts, Apple Control Centre, talking island

- **Menu bar looks:** Glass (default), **Chameleon** (`menubarLook: 'match'`: the bar takes the dominant colour of what is under it, sampled with one screen row, only while the bar is visible), Light, Dark.
- **Apps on the bar:** `menubarApps` (max 8), from the taskbar pins or the Start menu. Pages send only an index. A small dot shows a running app. Only the open menu's item is highlighted (`mb:openId`).
- **Top-left icon:** `menubarIcon` = `fac` (default), `apple`, `google`, `sphere`, `spark`. No upload. The Apple and Google marks are trademarks: leave them out of the Microsoft Store build if review objects.
- **Control Centre panel (the bar's switches icon):**
  - 340 wide, two columns, glass modules like macOS: Wi-Fi, Bluetooth, Nearby Sharing, Now Playing, Island and Widget round tiles, Dark Mode (white when on), Focus (Fyx's own timer), Display and Sound sliders, Show Seconds, Hide Automatically, then Calculator, Screenshot, Fyx Settings, and "Edit Controls".
  - A module whose value cannot be read is hidden, never faked.
  - System controls live in `lib/sysctl.js` (dark mode, built-in brightness, Wi-Fi and Bluetooth radios; fixed scripts, integers only, 4 s cap). The panel reads once when it opens, never on a timer, and a toggle rolls back if Windows says no.
- **Island at rest (longer, talking):**
  - 140 DIP wide (was 113), bar centre gap 168. The width is fixed, so a changing line never resizes the window.
  - Left end = face (its tint is the agent state). Right end = one short line, changed every ~8 s with a 200 ms fade: time, then "Hi name" or the greeting, then date. "Team 7:06" appears only when a to-do or event is due within 2 h, "Charging 78%" only when charging, "Battery 18%" only under 20%. Switch: `islandRotate`.
  - The red ring is gone from rest (it stays only on a real timer or an agent with a real estimate).
  - Notices (mail, moment, reminder) widen the pill for 6 s, then rest with a blue dot. Pointing at it shows the card with "Got it" and "Add to priority".
- **Island width bug (1.0.5):** at rest media, compose and timer size from their two ends only (the hidden title is never measured).
- **Battery rule (measured):** a smooth 60 fps animation in a see-through window costs ~180 ms/s of GPU work. Bars are stepped at ~8/s (island) or still (bar); the island's 8 s line is one timer that stops when hidden.
- **Widget:** header is logo, status, one round capsule (gear, minus, more), so nothing overlaps. Layouts: Classic (default), Bento, **Glance = Smart Stack** (a page each for Agent, Today, Focus, Brief, Mail, Week with dots; top page from `lib/tileOrder.js`; holds still 45 s after a touch; plus a Stocks-style "Up next" list), Black grid. Every notice has "Got it" (never comes back: `lib/dismissed.js`, shared with the island) and "Add to priority"; Gmail mail also has "Open" (exact message, URL built in main from the card's id).

### Update, 6 Dec (1.0.7 and 1.0.8): the redraw loop, a stack of useful pages, buttons that stay inside, a smaller dock

- **1.0.7 bug (Glance redrew ~35 times a second, ~1,380 ms/s):** `watchGrid` noted the grid's size before `fitText`, fitting changed the height, the size watcher saw a "new" size and drew again, for ever. Rule: the size a grid is known by is taken AFTER drawing and fitting (`noteGridBox()`), and a size that will not settle is given up on (more than 4 drawings in a second stops the watching). Guard: `test/gridwatch.test.js`. Pictures cannot show a loop: always take the settled CPU number (`fyxcpu.ps1`) before calling a build done.
- **Stack pages earn their place (1.0.8, `TileOrder.stackWorthy/stackPages`):** of six cards only these are pages: Agent while it is doing, waiting on or has just finished something (never the idle "build anything" card); Today when a to-do was put first or three or more are open; Focus while a timer runs or a to-do was put first; Brief when Fyx did jobs or a thought has a real press (a recap with no press is not a page); Mail when a mail card or reply waits; Week on a 3-day streak or Sunday evening with 3+ done. When nothing earns a page the agent card stays (its New task is the way in). A deadline mail (+260) or a to-do put first (+240) is worth the top card; a working agent still wins.
- **Notice answers never leave the card:** the last button has three sizes (`Add to priority`, `Priority`, the flag alone) and `fitActs()` picks the largest that fits after each drawing; no fixed width guess. A recap or thought has no "Add to priority" (it is not a thing to do).
- **Dock (1.0.10, the owner's picture):** each item is its icon over its name (64 x 46, text 10.5, icons 17) in a 20 px-radius capsule; the main item is a bright block (64 x 48: `--dk-main` / `--dk-main-ink`, white in dark, ink in light, the primary in Material) reading "Talk" with a mic (the same box as before: say it or type it); the green dot sits on the code icon's corner. 1.0.8 had a one-row 32 px dock; the owner then sent this picture.
- Snapshot flag `--hint`: the evening recap with "Move to tomorrow".
- **Idle power (1.0.9):** 1.0.8 measured 49 ms/s with nothing playing (0.61% of all cores); 42 of it was the main process. A 15 s main-process CPU profile (`--inspect=9229`, then a Profiler.start/stop over the inspector) showed ~15 ms/s in `structuredClone`: `settings()` copies every setting on every call, and `floatIsland()` (pointer timers, 3 to 10 times a second each) called it only to read `floatStyle`. Rule: a timer that wants one value reads it with `settingNow(key, fallback)` (no copy, never change what it returns); `settings()` is for code that needs the whole object. Next-biggest idle cost: `readLive` (the status files of VS Code windows) read twice per `followAgent` tick, ~5 ms/s.

## 3. Type

- **Font:** superseded on 5 Dec evening by Inter (see the update above). Segoe UI Variable stays only as the fallback. Outfit and Bricolage stay only on marketing-like pages (first run hero), never on the island, widget, menu bar or panels.
- **Numbers** (clock, timers, progress "4/8", battery %): `font-variant-numeric: tabular-nums`, so they don't wiggle as they change.
- **Sizes and weights** (px at 100% scaling):

  | Use | Size | Weight | Notes |
  |---|---|---|---|
  | Island compact primary | 13 | 600 | |
  | Island compact secondary | 12 | 400, `--ink-2` | |
  | Expanded title | 15 | 600 | letter-spacing -0.01em |
  | Body | 13 | 400 | |
  | Caption and secondary | 11 | 400 | |
  | Menu bar items | 13 | app name 600, rest 400 | |
  | Menus | 13 | 400 | |
  | Widget title | 15 | 600 | |
  | Widget big number | 28 | 600 | tabular |

- **Words are never cut** (owner's rule; no `…` and no letters falling off). Fit by choosing shorter content:
  - the task's short name, or "Building · 4/8" instead of the whole sentence;
  - the step instead of the full path;
  - "Navbar.tsx" instead of "src/components/Navbar.tsx".

  Lines wrap only at spaces (`overflow-wrap: normal; word-break: normal`). A path or file name never breaks mid-word.

## 4. Spacing and shape (4 px grid)

**Spacing:** use only 4, 8, 12, 16, 20 or 24. Nothing touches an edge.

**Island, compact (resting with something live):**
- 36 px tall, radius 18 (fully round).
- **Leading element:** 24 px, inset 6 px from the top, bottom and left, so it sits concentric. It's album art (radius 6), an app or agent mark (round), or a state ring.
- **Trailing element:** 20 to 24 px, inset 8 px from the right. It's the waveform, a progress ring, a timer or a fraction.
- **Text** sits between them with 8 px gaps. One line, or two lines only when expanded. The compact island never shows two lines (today's "M83 · Spotify" is clipped by the edge).
- **Width:** content plus margins, 160 to 300 px, animating between sizes.

**Island, idle (nothing live):** a 120 × 8 px black capsule (radius 4) at the top centre, or the Fyx mark only. No text, no animation.

**Island, expanded** (hover or click):
- 360 to 400 px wide, 84 to 200 px tall, radius 28 (concentric with the 16 px padding).
- Its height follows its content, as Apple's does.
- Rows are 8 px apart and sections 12 px apart.
- Buttons are 32 px round, `--surface-2` on black, with an icon in `--ink`. The main action is 32 px with an `--ink` background and black icon (Apple's white play button).

**One piece:**
- No second black circle beside the island; today's "grid" button goes.
- Its action (open the menu or cards) lives inside the expanded island as a trailing 28 px button. Right-click on the island also opens it.
- Hints like "Scroll here, or tap the bubble, to switch" are shown at most once, inside the expanded island, in `--ink-2`, never on the wallpaper.

**Progress:**
- Use a ring in the trailing slot: 20 px, 2.5 px stroke, track `rgba(255,255,255,.18)`, fill the state colour.
- Or a 3 px bar inside the expanded island, inset 16 px, radius 2.
- Never a line along the outer edge: it pokes out of the rounded shape.

**Widget:**
- **Body:** `--surface`, radius 24, padding 12. Tiles are `--surface-2`, radius 16 (24 − 8, concentric), with 8 px gaps between tiles.
- **Header row:** the Fyx mark (flat, 24 px), then "Connected · project" in `--ink-2` 12 px. Date and time go top right in `--ink-2`.
- **Tile anatomy:**
  - a 12 px label in `--ink-2`;
  - a 15 to 17 px title in `--ink` 600;
  - a detail line in `--ink-2`;
  - a status dot or ring in the state colour;
  - buttons: capsules 28 px tall, `--surface` on `--surface-2`, 12 px text 600.
- **Bottom action dock:** a capsule on `--surface-2`. The primary action ("Ask") is `--ink` on `--surface` reversed, the way Apple puts one strong button among plain ones.
- **No** pastel fills, glossy sphere or typing caret in the header.

**Menus and panels:**
- Radius 10, padding 5. Rows 24 px tall, 13 px text, 8 px side padding.
- The hover row is `--blue` with white text, radius 5. Separators are 1 px `--sep`, inset 8 px.
- Shortcuts sit right-aligned in `--ink-2`.
- See-through look: background `rgba(36,36,36,.82)` dark or `rgba(246,246,246,.82)` light, with Windows acrylic where available. Solid look: `--surface`.

## 5. Symbols

- **One icon set everywhere:** outline icons on a 24 px grid, 1.5 px stroke, round caps and joins, drawn at 16 or 20 px (Lucide, ISC licence, is already this style; vendor the few needed as inline SVG).
- **Filled glyphs** only for state dots, play/pause and the main action.
- **No emoji in chrome.** No 3D or glossy marks inside the island, menu bar or widget header: the Fyx mark is flat (white on black in the island; deep blue or `--ink` elsewhere).
- **Status icons in the menu bar** mirror macOS: Wi-Fi arcs, battery outline with fill, speaker with waves, two switches (Control Centre). Same stroke, 16 px, `--ink`.

## 6. Motion

- **Size and shape changes:** 0.42 s `cubic-bezier(.32,.72,0,1)`, Apple's spring-like ease, already used in float.css. Content cross-fades over 0.2 s.
- **Nothing loops while idle.** The waveform moves only while media plays. A ring turns only while working. Dots don't pulse forever. This matters as much for battery as for calm.
- **`prefers-reduced-motion`:** no movement, only fades.

## 7. Settings: one Control Centre

The owner: settings "feel like searching an encyclopedia". The new top level is one screen:
1. **Three big tiles** in a row: **Island**, **Widget**, **Menu bar**. Each has an on/off switch, a small live preview, and "Customise ›".
2. **Then four rows:** "Hey Fyx" (on/off, Set up), Start with Windows, Appearance (Light · Dark · Auto), Ask Fyx shortcut.
3. **"More ›"** holds everything else, grouped: mail, voice, privacy and report, about. Nothing is lost, just one level down.

**Customise pages:**
- one screen each, with a live preview at the top and **at most 6 choices**;
- no nested pages;
- the same switches never appear in two places (tray, widget menu and settings all open this same Control Centre).

## 8. Checks before calling a surface done

1. Snapshot it: `electron . --demo --snapshot out.png --mode <float-island | float-island-bot | widget | widget-island>` with `FYX_TEST_HOME` set. Look at it against these rules.
2. No element closer than 6 px to the island's edge. No clipped text. No `…`.
3. Only the token colours above appear in the surface's CSS. Grep for hex colours that aren't in this file.
4. Nothing animates when nothing is happening (see section 6).

## Update, 6 Dec (1.0.11): the greeting card, a stack that turns by itself, Fyx today, notes

- **Greeting card (Glance M/L):** a glass card under the head. Left: the greeting (a different one each time the person comes back) and what matters now. Right: the time, which gives way to the date every 15 s (a fade, from stack.js's existing 15 s tick). Its id is `hclock`: the older `wclock` line in app.js writes plain text over anything with that id (it made the clock small and plain).
- **Sizing loop fixed:** in Glance the greeting is `flex: none` and the grid `flex: 1 1 0`. Before, a full grid squeezed the greeting, rows were removed, the greeting grew back and the grid shrank, so cards were fitted to a size they did not end at (rows lost with empty space left).
- **The stack turns by itself:** `stackAutoPlan` / `stackAutoTurn` (layouts.js) with `TileOrder.stackDwell`: 2 min for what matters (an agent waiting or working, an urgent mail, a to-do put first), 80 s for useful pages, 40 s for the rest (timer, week, notes). Never while the pointer is on the stack, for 45 s after a hand moved it, while hidden, away or asleep, with the Ask sheet open, or in a snapshot. Its own glide is not taken for a hand (`stackAutoAt`). How long a page has been on top is counted from when it came on top (`stackShown`), so redrawing does not postpone a turn.
- **More pages:** the 2nd and 3rd important mails are pages of their own (`mail:1`, `mail:2`, "2 of 3"); "Fyx today" is second (a ring of the day's to-dos done, and beside it what Fyx did: mails sorted and how many important, replies drafted, events got ready, dates added, coding tasks done, notes kept; real counts only); Notes is last.
- **Notes (lib/notes.js, built by a helper, 35 tests):** two kinds, "For you" (a mail's moment, a reply drafted, a coding task finished) and "About you" (habits from real presses, after about a week, the same bar as the widget's adapting). Synced at most once a minute from what today() already holds; × forgets a note for good. Stored mail moments are real dates ("Mon 7 Dec, 10:30 AM"), never "tomorrow", because a kept note would turn untrue the next day. When room is short, a row goes from the kind that has more, so both kinds stay; the card's top line carries the first kind's name.
- **Stack 1.3 : list 1** (was 1.2) so the greeting card's height comes mostly out of the list.
