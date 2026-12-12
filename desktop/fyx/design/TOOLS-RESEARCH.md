# Fyx: open-source tools and proven ways for where Fyx is weak (12 Dec 2026)

Research notes only. No code was changed.

Every pick below has to fit what Fyx is:

- Electron 45 on Windows 11 (Mac and Linux builds too). CommonJS in the main process. Plain JS and CSS pages with a strict CSP (`style-src 'self'; script-src 'self'`). No React or Vue in the pages.
- The installer is ~380 MB already. A few MB more is fine. Hundreds of MB is not.
- What the person types or has stays on the computer. Text goes to a model only when they press a button. Free tiers only.
- Users are mostly in India and often type Hinglish.
- Licenses: MIT, Apache, BSD and MPL are fine. GPL and AGPL are flagged.

How to read this:

- Dates and sizes come from npm, GitHub, NuGet, PyPI or the vendor's own pages, read today.
- **(not confirmed)** means I could not check it against a primary source today.
- "Today in Fyx" sections describe code I read in this repo on 12 Dec 2026. Some of it is new and may not be committed yet.

## Short answers

| Area | Top pick | Why, in one line |
|---|---|---|
| 1. Spelling | Keep Fyx's own `lib/spell` (SymSpell word list). Test **harper.js** next to it as the grammar layer. | Fyx's list-based fixer is the right shape. Harper (Apache-2.0, ~21 MB) adds grammar and runs offline in milliseconds. Electron's `webFrame` spell API is broken on Windows. |
| 2. Job forms | Keep Fyx's page script, but **send trusted input through Electron itself** (`webContents.debugger` CDP or `sendInputEvent`). Fix the react-select blur. | No new package. Real-looking clicks and keys are what React widgets expect. Skyvern is AGPL. browser-use and AIHawk are Python. |
| 3. Desktop apps | Keep the long-lived helper. Move it from PowerShell's managed UIA to the **COM UIA3 client** (a small C# helper with **FlaUI**, MIT). Use events and timeouts. | Same design the fast tools use. UIA3 adds timeouts and works better with Chromium's new native UIA. |
| 4. Plan boxes | **Hand-made HTML boxes + one SVG layer.** Use **Drawflow** (MIT, 46 KB) only if dragging is needed. | Zero dependencies and CSP-safe by design. React Flow and Rete need a framework. |
| 5. WhatsApp | **Draft only.** Use `wa.me/...?text=` or paste into the open chat box. The person presses Send. | Unofficial clients and auto-sends break WhatsApp's terms. India sees millions of bans a month. The Cloud API now bars general AI assistants. |
| 6. YouTube skip | Stop polling blindly. **Look fast only while an ad runs.** Try a **hit-test at the Skip spot** and **UIA events**. An optional extension is the fastest path. | Extensions react to DOM changes in milliseconds. From outside, events and targeted hit-tests beat whole-player scans. |

---

## 1. Offline spelling (and maybe grammar)

### Today in Fyx

- `lib/tidy.js` has the fixed list of ~130 misspellings.
- `lib/spell/index.js` (12 Dec 2026) adds SymSpell's 82,765-word English frequency list (MIT, see `lib/spell/LICENSE-words.txt`).
- It also adds a typing-aware edit distance and a Hinglish/chat allow-list.
- It leaves names, ALL CAPS, words with digits and words of 3 letters or fewer alone.
- So "experincning" is now caught. That word is 2 edits from "experiencing".

The question now is not "which library" but "what to add, and how to prove it is better".

### Options

| Option | What it is | License | Size | Maintenance | Quality and speed | Hinglish and names |
|---|---|---|---|---|---|---|
| **Fyx `lib/spell`** (today) | SymSpell frequency list plus Fyx's own distance | MIT (word list) | ~1.4 MB list | Ours | Fast. Frequency-ranked. Spelling only, no grammar. | Allow-list plus "two Hindi-only words means Hinglish, so only very close slips change" |
| **harper.js** (Automattic Harper) | Rust grammar + spelling checker compiled to WASM | **Apache-2.0** | npm says 95.8 MB unpacked, but that holds 2 WASM builds and 2 inlined copies. One build is `harper_wasm_bg.wasm` 20.6 MB + `index.js` 142 KB, so **~21 MB shipped**. | v3.2.0 on 13 Nov 2026, v3.0.0 on 27 Oct 2026. 18.3k stars. Very active. | README: "milliseconds to lint a document". Uses "less than 1/50th of LanguageTool's memory". Grammar + spelling. Reviews note false flags on some brand names. | `linter.importWords([...])` adds words. `setLintConfig` turns rules off (for example SpellCheck). Dialects include **Indian** in harper-core. Check that the JS enum exposes it **(not confirmed)**. |
| **nspell** + **dictionary-en** | Hunspell in pure JS | MIT; dictionary is MIT AND BSD | nspell 42 KB; dictionary-en 4.0.0 575 KB | nspell 2.1.5, few changes lately (no archive notice) | Good detection. Suggestions are slower than SymSpell. Large dictionaries can block the thread while loading, so users run it in a worker. | `add()` and `personal()` for allow-lists. dictionary-en v4 is ESM-only, but its .aff/.dic files can be read with `fs`. |
| **typo-js** | Hunspell-style checker | BSD-3-Clause | 733 KB, with en_US | v2.0.0 on 16 Nov 2026, a rewrite | v1 was known for very slow suggestions on long words ("over 7 seconds" in one project). v2 adds bitmap filtering, a Bloom filter, a per-word cache and time-sliced loading. No published benchmark. | Custom word lists |
| **spellchecker-wasm** | SymSpell in Rust, compiled to WASM | MIT | 19 MB unpacked (dictionaries for 7 languages). English alone is smaller. | v0.4.0 on 18 Oct 2026 | "Sub-millisecond". Frequency-ranked. `suggestCompound` handles run-together words. | No documented "add word" API, so filter outside it |
| node-symspell / node-symspell-new | SymSpell JS ports | MIT | small | 0.1.7 on 8 Jan 2025; author calls it work in progress | Fine algorithm, young port | Filter outside |
| `symspell` (npm) | Another SymSpell port | **LGPL-3.0 (flag)** | small | 0.6.1 | n/a | n/a. Avoid because of the license. |
| **LanguageTool** (local server) | Java grammar + spelling server | LGPL-2.1+ | zip ~235 MB, plus a Java 17 runtime. The English n-gram data adds many GB (Harper's README says ~16 GB). | Active | Best open grammar rules. Heavy RAM and slow start. | Rules are per language. No Hinglish. |
| **Windows Spell Checking API** via `windows-spellchecker` | N-API binding to ISpellChecker | MIT | small, prebuilt for x64 and arm64 | v0.3.1, about 2 years old, very few downloads | The OS checker, same family as Edge. Supports en-IN if the language is installed. Windows only. | `addWord` **writes into the person's own Windows dictionary forever**, so don't use it. Keep Fyx's own ignore list instead. |
| **Electron `webFrame.isWordMisspelled` / `getWordSuggestions`** | Chromium's checker | (Electron) | 0 MB | see below | **Broken on Windows for en-US** | n/a |

### Known Electron problem on Windows

- Electron's docs say Windows uses Hunspell.
- But Chromium on Windows "will first try to use the platform spell checker". Electron PR #48843 (in v39.1.2, 11 Nov 2025) talks about "initializing the platform spellchecker on windows".
- Issue **electron/electron#28684**, "Renderer spellcheck API does not work on Windows", was opened 15 Apr 2021.
  - `webFrame.isWordMisspelled('testt')` returns `false`. `getWordSuggestions` returns empty. There are no errors.
  - It worked for some languages (nl, en-GB) but not en-US.
  - Only the `context-menu` event's `params.dictionarySuggestions` works.
  - The issue was **closed "not planned" on 6 Nov 2026** after a stale bot cycle. No fix.
- In short, the built-in checker can underline words in an editable box. It cannot be called reliably from code to check a draft on Windows.

### Keeping Hinglish and names safe (what works in practice)

1. **Allow-lists beat language detection** for romanized Hindi. There is no standard spelling: nahi, nahin, nai and nhi all appear. Fyx already does this.
2. **Learn from the person's own sent text, on the device.** Any word they typed twice and never corrected is theirs. Add it to a local personal list. This catches friends' names, places and "chudham"-type words without guessing.
3. **Names:** skip capitalized words in mid-sentence (Fyx does this). Also skip words that appear in the person's contacts, calendar or email senders, if Fyx already has them locally.
4. **Only change a word when a common English word is close for its length.** For example, distance 1 for 4 to 6 letters, and distance 2 only for 7 letters or more and when the suggestion is much more frequent. Otherwise underline or leave it.
5. **In a message that looks Hinglish**, only fix very close slips (Fyx does this).
6. **Never auto-change in chat apps.** Show the fix and let the person accept it. Changing a right word is worse than leaving a typo (Fyx's own rule).

### Recommendation for Fyx

- **Keep `lib/spell` as the spelling engine.** It is small, fast, MIT, CommonJS and already Hinglish-aware. No library above is clearly better at spelling alone.
- **Add harper.js only as the optional "grammar" layer**, for emails, not WhatsApp lines:
  - It is Apache-2.0 and about 21 MB if only one WASM build is shipped.
  - Run it in a `utilityProcess` or `worker_threads`. Use `LocalLinter` in Node, because `WorkerLinter` needs browser APIs. It is ESM, so load it with dynamic `import()`.
  - Feed it the same Hinglish list and personal words with `importWords`.
  - Turn off its SpellCheck rule if `lib/spell` keeps owning spelling.
- **Measure before shipping it** (the owner's rule). Use one test set:
  - 200 real typos (Wikipedia's common misspellings list, for testing only)
  - 200 real Hinglish chat lines
  - 100 Indian names
  - 50 short emails with grammar slips
  - Score each engine on: typo caught, right top suggestion, false changes on Hinglish and names, and ms per message.
  - Engines: lib/spell, Harper, nspell, windows-spellchecker.
- **Skip:** LanguageTool (too big, needs Java), Electron `webFrame` (broken on Windows), the `symspell` npm package (LGPL).
- **Mac/Linux:** Harper and lib/spell are cross-platform. windows-spellchecker is not.

Links:
- Harper: <https://github.com/Automattic/harper>, README <https://raw.githubusercontent.com/Automattic/harper/master/README.md>, Node usage <https://writewithharper.com/docs/harperjs/node>, rules <https://writewithharper.com/docs/harperjs/configurerules>, Dialect enum <https://docs.rs/harper-core/2.4.0/harper_core/enum.Dialect.html>
- nspell: <https://github.com/wooorm/nspell>. typo-js: <https://github.com/cfinke/Typo.js>. Slow typo.js suggestions: <https://www.github.com/swenson/ace_spell_check_js/pull/4>
- spellchecker-wasm: <https://github.com/justinwilaby/spellchecker-wasm>. SymSpell: <https://github.com/wolfgarbe/SymSpell>
- windows-spellchecker: <https://github.com/rotemdan/node-windows-spellchecker>
- LanguageTool server: <https://dev.languagetool.org/http-server>
- Electron issue: <https://github.com/electron/electron/issues/28684>. PR: <https://releases.electronjs.org/pr/48843>. Docs: <https://www.electronjs.org/docs/latest/api/web-frame>, <https://www.electronjs.org/docs/latest/tutorial/spellchecker>
- Chromium on Windows uses the platform checker first: <https://chromium.googlesource.com/chromium/src/+/refs/tags/90.0.4430.221/components/spellcheck/spellcheck.md>

---

## 2. Browser agents for job applications and other forms

### Today in Fyx (from reading `lib/work/forms/page.js`)

- Text boxes are filled with the native value setter, then synthetic `input` and `change` events. Then the box is **blurred** (`setNative`, lines 509-529).
- Typed dropdowns (`role=combobox`):
  - Fyx calls `setNative` (which blurs).
  - It waits up to 900 ms for `[role=option]`.
  - It clicks an exact text match, or the only option. Otherwise it clears the box.
- Radios and checkboxes use `.click()`. File boxes use `DataTransfer` + `change`.
- The field finder (`CONTROL`, line 24) covers input, select, textarea, contenteditable and `role=textbox/radio/checkbox/combobox`. **It does not cover plain `<button>` answer groups.**
- All events are synthetic (`isTrusted = false`).

### Two likely causes found while reading (check on a live page)

- **Greenhouse "Country" (react-select).** react-select closes its menu and clears what was typed when its input loses focus. That is its default `onInputBlur`. `setNative` blurs right after typing, so the list may close before Fyx looks for options. Then Fyx clears the box as "no matching choice". Also, the exact-text match fails when the option reads "India (+91)" and Fyx typed "India".
- **Ashby Yes/No.** If these are plain `<button>`s and not `role=radio`, Fyx never sees them as a field.

### Options

| Tool | What it is | License | Language and size | Status | Fit for Fyx |
|---|---|---|---|---|---|
| **Skyvern** | Vision LLM + DOM agent. Has a job-application demo. | **AGPL-3.0 (flag)** | Python, server | ~23.7k stars, active. WebBench 64.4%. | Can't ship (AGPL + Python + cloud models). Ideas only. |
| **browser-use** | LLM browser agent. Now "writes Python against raw CDP in a persistent REPL". Its fast mode "acts on accessibility-tree ids". | MIT | Python 3.11+ | ~123k stars, 1.0.12 | Not embeddable. The idea worth copying: give the model an **accessibility-tree snapshot with ids**, not raw HTML. |
| **Stagehand** (Browserbase) | `act` / `observe` / `extract` on top of CDP. **v3 (29 Oct 2025) dropped Playwright** and talks to Chrome over CDP. It caches found elements and actions and "self-heals" when a site changes. | MIT | TypeScript (also Python and Go) | ~26.3k stars, v4 out | Could drive a CDP endpoint, but that needs a debug port on Fyx's Electron. **Copy the design:** cache "how to fill field X on site Y", re-ask the model only when the cache fails. |
| **Playwright** | Test and automation library | Apache-2.0 | Node | Microsoft, active | For Electron it only has an experimental test launcher or `connectOverCDP`. **Copy its methods** through Electron's own CDP: role locators, auto-wait, trusted input, `setInputFiles` (= CDP `DOM.setFileInputFiles`). |
| **AIHawk / Jobs_Applier_AI_Agent** | Finds jobs on 38 sources, scores them, fills company forms in Firefox | Page says **MIT** today. Check the LICENSE at the commit you read, because it changed over time **(not confirmed)**. | Python | ~32.8k stars | Needs a **paid** model router. Not usable. |
| **Job App Filler** (berellevy) | Extension for Workday and iCIMS | BSD-3-Clause | TS + React UI | v2.1.2/2.1.3 | Good reference. One `FormField` class per site field, found by XPath. A **MutationObserver re-scans** when the page adds fields. React fields need "the method that updates the field's state" (onChange for text, **onBlur when the field validates on the front end**). Remembering dropdown answers is not built yet. |
| **Autofill-Jobs** (andrewmillercode) | Vue extension for Greenhouse, Lever, Dover, Workday | MIT | small | "not actively maintained" | Tip: "Greenhouse uses React components, Lever does not". On Workday "keep the tab fullscreen" because some elements don't render in small windows. |
| **Autograph** | Free autofill, 21 ATS including Ashby | **GPL-3.0 (flag)** | extension | v0.1.0 | Don't copy code. |
| **Simplify Copilot** | Closed-source autofill, "100+ portals" | closed | n/a | n/a | How it works is not public. Reviewers: Greenhouse near the ceiling, **Workday ~70% field accuracy**, later-step dropdowns partial. |
| career-ops `APPLY_AUTOFILL.md` | Agent notes for Ashby, Lever, Workable | not stated | doc | 2026 | "react-select and combobox dropdowns **recreate their DOM on every keystroke**": type character by character with short delays and **re-query** every time. Never submits. On Lever it never touches radios, checkboxes or captcha. |
| Browserless "Ashby prepare application" skill | Agent recipe | vendor page | doc | 2026 | Ashby: native setter + bubbling `input` and `change` ("Simply assigning .value may not update Ashby's form state"). Choose options **by visible label**. Some `/application` pages need `a#job-application-form` clicked once before fields appear. |

### Techniques for Fyx's four weak spots

**A. Trusted input from inside Electron (the base for all the others).**

- `webContents.debugger.attach('1.3')`, then `sendCommand`:
  - `Input.dispatchMouseEvent` (mousePressed, then mouseReleased, at the element's centre)
  - `Input.insertText`
  - `Input.dispatchKeyEvent` (ArrowDown, Enter, Tab)
  - `DOM.setFileInputFiles` for uploads
  - `Accessibility.queryAXTree` to find "combobox named Country" or "button named Yes"
- Simpler subset with no debugger: `webContents.sendInputEvent({type:'mouseDown'|'mouseUp'|'keyDown'|'char', ...})` and `webContents.insertText(text)`.
- These events are `isTrusted`, with the full pointer, mouse and click order. That is what React widgets, react-select (opens on mousedown) and button groups listen to.
- Cost: 0 MB.
- Limit: the CDP session ends if DevTools opens on that window.

**B. React-select / searchable dropdown (Greenhouse "Country").**

1. Scroll the field into view.
2. Do a trusted mousedown on the control. Or focus the input and press ArrowDown. react-select-event opens menus exactly this way: "focusing the input and simulating a down arrow keypress".
3. Type with `insertText` in small chunks. **Do not blur.**
4. Re-query `[role=listbox] [role=option]` after each chunk (the DOM is rebuilt every time). Wait up to ~1.5 s.
5. Pick the best match on cleaned-up text: lower case, cut "(+91)", flags and codes. Accept "starts with" or "contains" when exactly one option fits. Keep a small synonym map (India / IN / Bharat; US / United States).
6. Do a trusted click on the option, or press Enter while it is highlighted.
7. **Check that the shown value now holds the choice.** Only then blur.
8. If nothing fits, clear and ask the person. Never pick "Other" on its own.

**C. Yes/No button groups (Ashby and others).**

- Add a "choice group" field kind: a question label, plus 2 to 5 nearby `<button>` or `[role=button]` elements with short texts (Yes / No / Prefer not to say), inside one fieldset or container.
- Choose by **visible label**.
- Do a trusted click.
- Check that it took: `aria-pressed`, `aria-checked`, a changed class, or a hidden input's value.

**D. Resume parsing that overwrites fields.**

Lever, Ashby and Workday parse an uploaded resume and fill fields themselves. Workday's parser often puts dates and titles in the wrong place. So:

1. **Upload first.** Wait until the page settles: no field value changes for ~1.5 s (MutationObserver plus reading values), or the "parsing" spinner is gone.
2. Fill only boxes that are empty or that the parser got wrong.
3. Do a **final read-back pass** right before handing over. Any box whose value changed since Fyx filled it gets re-filled or shown to the person.
4. For the file itself, prefer CDP `DOM.setFileInputFiles` (what Playwright uses) over `DataTransfer`. Some upload widgets ignore synthetic `change` **(not confirmed for each ATS)**.

**E. Workday multi-page flows.**

- Treat it as a loop of pages: name the step from its heading, then discover, fill, verify, and wait for the person's "Do it" (the plan card).
- Then press "Save and Continue" and wait for the heading or URL to change and the DOM to settle.
- Use Workday's **`data-automation-id`** attributes as stable hooks. Nexthink's Workday guide lists `data-automation-id`, `data-uxi-element-id` and `data-uxi-widget-type` as Workday's own attributes. Read the exact ids from a live page.
- Keep the form window at least 1280 px wide (Autofill-Jobs' fullscreen note).
- From experience, **(not confirmed today)**:
  - Workday dropdowns are a button that opens a popup listbox, often with a search box.
  - "My Experience" needs one "Add" click per job.
  - Dates are split into month and year boxes.
- Every employer runs its own Workday tenant, so accounts and saved answers don't carry across companies.

### Recommendation for Fyx

- Keep the page-script design. Fyx's privacy and "never submit" rules are right, and copying any agent above would add Python or AGPL code.
- Make three changes, in this order:
  1. A **trusted-input layer** (CDP via `webContents.debugger`, with `sendInputEvent` as a fallback).
  2. The **react-select recipe** (no blur, re-query, cleaned-up match, verify).
  3. **Choice-group discovery** for Yes/No buttons.
- Then add **upload-first plus a final read-back** for resume parsing, and a **page loop** for Workday.
- Borrow Stagehand's idea of a **per-site action cache**, so repeat visits to the same ATS need no model. `learn.js` and `skills.js` look like the natural home.
- Test on one real Greenhouse, Lever, Ashby and Workday form each. Record each run in fac-tests, as the test-records rule says.

Links:
- Skyvern <https://github.com/Skyvern-AI/skyvern>. browser-use <https://github.com/browser-use/browser-use>. Stagehand <https://github.com/browserbase/stagehand>, v3 post <https://browserbase.com/blog/stagehand-v3>, v3 docs <https://docs.stagehand.dev/v3/migrations/v2>
- AIHawk <https://github.com/feder-cr/Jobs_Applier_AI_Agent_AIHawk>. Job App Filler <https://github.com/berellevy/job_app_filler>. Autofill-Jobs <https://github.com/andrewmillercode/Autofill-Jobs>
- career-ops autofill notes <https://raw.githubusercontent.com/santifer/career-ops/main/docs/APPLY_AUTOFILL.md>. Browserless Ashby skill <https://cloud.browserless.io/skills/jobs.ashbyhq.com/prepare-job-application>
- react-select-event <https://github.com/romgain/react-select-event>. react-select with Playwright <https://hashnode.com/posts/how-to-select-an-option-from-a-react-select-dropdown-using-playwright/67c579ed1ff6f099f5a4c7a8>
- Workday attributes <https://docs.nexthink.com/platform/user-guide/adopt/guide-creation-and-management-from-nexthink-applications/configuring-adoption-settings/use-case-element-selectors-for-workday>
- Simplify reviews <https://jobright.ai/blog/?p=5309>, <https://jobhire.ai/blog/simplify-jobs-review>
- Electron debugger <https://www.electronjs.org/docs/latest/api/debugger>. webContents (`sendInputEvent`, `insertText`) <https://www.electronjs.org/docs/latest/api/web-contents>

---

## 3. Windows desktop app automation (click, type, read native apps)

### Today in Fyx

- `lib/work/forms/uia.ps1` is a **long-lived PowerShell process** speaking one JSON line per command.
- It uses `System.Windows.Automation`. That is the .NET managed UIA client, called "UIA2" in FlaUI's terms.
- It uses CacheRequest in places (`New-Cache`, `Skip-Fast`).
- The `read` command walks up to 8,000 nodes.

### Options

| Tool | What it is | License | Language and size | Status | Notes |
|---|---|---|---|---|---|
| **Microsoft UFO² / UFO³** | Windows desktop agent: UIA + Win32 + COM, hybrid vision and UIA control finding | MIT | Python 3.10/3.11 | UFO² is stable/LTS. UFO³ "Galaxy" came Nov 2025. | "Speculative multi-action" cut LLM calls by 51%. Calls app APIs (COM, for Office) before clicking. Architecture reference only. |
| **Windows-MCP** (CursorTouch) | UIA-based desktop control for any LLM | MIT | Python 3.14+ | ~12.8k stars | Says **0.2 to 0.5 s between actions**. Tips: cap tree size (`MAX_TREE_ELEMENTS`), skip processes whose trees stall, merge Chromium's one-node-per-glyph text, use `WaitFor` inside one call. |
| **FlaUI** | .NET wrapper for UIA2 and **UIA3 (COM)** | MIT | .NET 6/8 and **.NET Framework 4.8** | 5.0.0 on 25 Feb 2025, 3.2k stars, ~5.9M NuGet downloads | UIA3 is "the newer one that should be maintained" and works better with WPF and Store apps. **FAQ: once UIA2 is loaded in a process, UIA3 in the same process behaves like UIA2**, so use a separate process. |
| **pywinauto** | Python Win32 + UIA automation | BSD-3 | Python | 0.6.9 on 6 Jan 2025 | Mature, but needs Python. |
| **nut.js** | Cross-platform mouse, keyboard and image matching | Source public, but **prebuilt packages are behind a paid registry** ($20/month core) | Node native | Public npm packages withdrawn | Not a UIA tree tool. Avoid. |
| node-winautomation | Native addon: UIA + Office COM | MIT | 880 KB, **compiles at install** (needs VS C++ tools) | 1.0.3, Feb 2026, new | Risky for an installer (no prebuilt binaries). |
| electron-edge-js | Runs .NET inside the Electron process | MIT | native | Supports **Electron 45** (Windows x64/arm64) | Could host FlaUI in-process. Caveats: long .NET work freezes the main thread, reload crashes. A separate process is safer. |
| NodeRT `@nodert-win11/windows.ui.uiautomation.core` | WinRT "UIA Remote Operations" bindings | (NodeRT) | native, compiles | old | Remote Operations batch many UIA steps into one cross-process call (Windows 10 2104+). Advanced. |
| umbriel | "Drive a Windows machine from **Bun**" | MIT (earlier versions) | Bun FFI | 1.14.0 | Bun, not Node. Not for Electron. |

### How the fast, reliable tools do it

1. **One long-lived helper**, never a new PowerShell per call. Fyx already does this. The first .NET load is the slow part, and later calls are fast.
2. **Cache requests, also called bulk fetch.**
   - Microsoft: getting properties one at a time "is slow and inefficient because it requires a cross-process call for each property". A cache request gets "all of the desired properties for all of the desired elements with a single method call".
   - Use `FindAll` / `FindFirstBuildCache` with `TreeScope_Subtree` from a **scoped root**, instead of walking node by node.
3. **Events, not polling.**
   - Subscribe to FocusChanged, WindowOpened, StructureChanged and PropertyChanged on a non-UI **MTA thread**.
   - Microsoft: event handlers are always called on a non-UI thread. Add and remove handlers from the same single thread.
   - Re-read the cache only when an event says something changed.
4. **Timeouts.**
   - `IUIAutomation2.TransactionTimeout` defaults to **20 seconds**. So one hung app can freeze a helper for 20 s.
   - UIA3 (COM) can lower it, and `ConnectionTimeout` too. The managed `System.Windows.Automation` client does not expose these.
5. **Limits:** cap element counts, skip known slow processes, and merge glyph-level text nodes (Windows-MCP).
6. **API first, then UIA, then pixels** (UFO²). Use COM for Office, UIA for normal apps, and screenshots only as the last fallback.
7. **Chromium apps changed in mid-2025.**
   - Chrome 138+ (and Edge, WhatsApp Desktop, Teams and other Chromium shells) now expose **native UIA**, not an MSAA-to-UIA proxy. Chrome says this removed "added latency and compatibility issues".
   - Test Fyx's browser reading on current Chrome builds.

### Recommendation for Fyx

- Keep the long-lived JSON-lines helper. The design is right.
- Make the next step a **small C# helper on .NET Framework 4.8** (built into Windows 10/11, so no runtime download) using **FlaUI.UIA3** (MIT). Size is about 1-2 MB **(not confirmed, measure)**.
  - Same JSON protocol, so `uia.js` barely changes.
  - It gains UIA3 (COM), transaction and connection timeouts, proper event handlers on an MTA thread, and better behaviour with Chromium's native UIA.
- Keep the PowerShell helper as a fallback for one release.
- Don't mix UIA2 and UIA3 in one process (FlaUI FAQ).
- Look at Remote Operations only if measurements show the number of cross-process calls is still the bottleneck.
- Mac needs its own AXUIElement helper and Linux needs AT-SPI. UIA is Windows-only.

Links:
- UFO <https://github.com/microsoft/UFO>. Windows-MCP <https://github.com/CursorTouch/Windows-MCP>. FlaUI <https://github.com/FlaUI/FlaUI>, NuGet <https://www.nuget.org/packages/FlaUI.UIA3>, FAQ <https://github.com/FlaUI/FlaUI/wiki/FAQ>
- pywinauto <https://pypi.org/project/pywinauto/>. nut.js paywall posts <https://nutjs.dev/blog/i-give-up>, pricing <https://nutjs.dev/pricing/core>
- electron-edge-js <https://github.com/agracio/electron-edge-js>. node-winautomation <https://github.com/SrikanthVemulapally/node-winautomation>
- UIA caching <https://learn.microsoft.com/en-us/windows/win32/winauto/uiauto-cachingforclients>. Threading <https://learn.microsoft.com/en-us/windows/win32/winauto/uiauto-threading>. TransactionTimeout <https://learn.microsoft.com/en-us/windows/win32/api/uiautomationclient/nf-uiautomationclient-iuiautomation2-put_transactiontimeout>
- Remote Operations <https://www.github.com/microsoft/Microsoft-UI-UIAutomation>, <https://learn.microsoft.com/en-us/uwp/api/windows.ui.uiautomation.core.coreautomationremoteoperation?view=winrt-22621>
- Chrome native UIA (14 Aug 2025) <https://developer.chrome.com/blog/windows-uia-support-update>

---

## 4. Showing a plan as connected boxes (like n8n), in a strict-CSP vanilla page

### What the CSP allows

Fyx pages use `style-src 'self'`. Per MDN, under that policy:

- **Blocked:** `style="..."` in HTML, `setAttribute('style', ...)`, `el.style.cssText = ...`, and `<style>` elements.
- **Allowed:** `el.style.left = '40px'` (single CSSOM properties) and SVG attributes like `d`, `x1` and `transform` set with `setAttribute`. Classes and external CSS are always fine.

So any library that builds nodes with `innerHTML` containing `style=` will break. Libraries that set `el.style.prop` are fine.

### Options

| Option | Framework? | License | Size (min) | Maintenance | CSP fit | Notes |
|---|---|---|---|---|---|---|
| **Hand-made: HTML cards + one SVG layer** | none | ours | ~150-250 lines | ours | **Safe by design** | Real text (accessible, Inter font, Fyx theme). Curves are SVG `path d=` from `getBoundingClientRect()`. Animate with CSS classes. |
| **Drawflow** | none ("Vanilla javascript, No dependencies") | MIT | `drawflow.min.js` 46 KB + CSS 1.9 KB | 0.0.60 on 3 Sep 2024, 6.2k stars, slow | **Good.** Its source has no `setAttribute('style')`, `cssText` or `style=` strings. It only sets `style.top/left/transform`. Use `drawflow.min.css`, not `drawflow.style.js`. Node HTML goes through `innerHTML`, so never pass `style=` in it. | Has `editor_mode = 'view'` / `'fixed'` for read-only. JSON import and export. Zoom. |
| LiteGraph.js | none (canvas) | MIT | ~3.2 MB unpacked | 0.7.18 on 8 Jan 2024. The original repo is quiet; ComfyUI keeps its own fork. | Canvas, so CSP is fine | Looks like ComfyUI or Blueprints, not n8n. Canvas text is not readable by screen readers. |
| xyflow (React Flow / Svelte Flow) | **React or Svelte** | MIT | `@xyflow/system` 1.0.2 is only the core (d3-zoom/drag), **no vanilla renderer** | very active | n/a | Would need React or Svelte in the page. No. |
| Rete.js v2 | **React, Vue, Angular, Svelte or Lit** to render | MIT | core 226 KB unpacked | 2.0.6 | n/a | No plain-JS renderer. |
| JointJS (`@joint/core`) | none (SVG) | **MPL-2.0** (fine) | `joint.min.js` 476 KB | 4.3.5, active | Probably fine. Check for style attributes under the CSP **(not confirmed)**. | Powerful, but heavy for a few boxes. JointJS+ is commercial. |
| Cytoscape.js | none (canvas) | MIT | `cytoscape.min.js` 444 KB | 3.35.1, active | Canvas, likely fine **(not confirmed)** | A graph-analysis library. Styling to n8n's look is awkward. |
| Mermaid | none | MIT | large | active | Puts a `<style>` block inside each SVG, which `style-src 'self'` blocks **(not confirmed today)** | Text-to-diagram. Not a fit for a styled plan card. |
| `@dagrejs/dagre` (layout only) | none | MIT | `dagre.min.js` 51 KB (depends on `@dagrejs/graphlib`) | 3.1.5 | Pure maths, no DOM | Add only if plans branch a lot and need auto-layout. |

### Hand-made sketch (CSP-safe)

```js
// cards: <div class="plan-node" data-id="s1">...</div> laid out by CSS grid/flex (columns = steps)
// links: one <svg class="plan-links"> under the cards
function link(svg, a, b) {
  const r = svg.getBoundingClientRect(), p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
  const x1 = p.right - r.left, y1 = p.top + p.height / 2 - r.top;
  const x2 = q.left - r.left,  y2 = q.top + q.height / 2 - r.top, dx = Math.max(40, (x2 - x1) / 2);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`); // attribute, not style
  path.setAttribute('class', 'plan-link');                                               // colours live in the CSS file
  svg.appendChild(path);
}
```

Re-draw on `ResizeObserver`. Step states (waiting, running, done, yours) are CSS classes only.

### Recommendation for Fyx

- **Hand-make it.** A plan card with 3-10 steps, mostly in a line with an occasional branch, needs no library.
- It costs nothing in size, cannot break the CSP, and matches Fyx's look exactly.
- If dragging and panning are wanted later, use **Drawflow** (MIT, 46 KB) in `view` mode, with the rules above.
- Add **dagre** (51 KB) only if plans become real graphs.
- Avoid xyflow and Rete (they need a framework), and LiteGraph (wrong look, canvas text).

Links:
- MDN style-src <https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/style-src>
- Drawflow <https://github.com/jerosoler/Drawflow>. LiteGraph <https://github.com/jagenjo/litegraph.js>. xyflow <https://github.com/xyflow/xyflow>. Rete <https://retejs.org/docs>
- JointJS <https://github.com/clientIO/joint>. Cytoscape <https://github.com/cytoscape/cytoscape.js>. dagre <https://github.com/dagrejs/dagre>

---

## 5. WhatsApp automation for a personal user

### The rules and the real risk

- **WhatsApp Terms of Service.** The version served today has effective date 4 Jan 2021.
  - It forbids use that involves "bulk messaging, auto-messaging, auto-dialing, and the like".
  - It lists acts you must not do "directly or through automated means".
  - Consequence: "we may take action with respect to your account, including disabling or suspending your account".
- **Unofficial libraries say so themselves:**
  - whatsapp-web.js: "WhatsApp does not allow bots or unofficial clients on their platform, so this shouldn't be considered totally safe."
  - Baileys: "We discourage any stalkerware, bulk or automated messaging usage."
- **Scale of bans in India** (news reports citing WhatsApp's monthly IT-Rules reports):
  - March 2026: about 59.78 lakh accounts banned, 13.76 lakh before any user report.
  - October 2026: about 44.29 lakh, ~10.5 lakh proactive.
  - WhatsApp says it flags accounts sending "a high or abnormal rate of messages".
  - Ban thresholds are not published. Developer guides say detection is heuristic and unpredictable.
- **WhatsApp Business Platform (Cloud API):**
  - It is official. Since 1 Jul 2025 it bills per message. Service replies inside the customer-service window are free.
  - But it needs a business number and a Meta business setup, and it **cannot see the person's personal chats**.
  - Since **15 Jan 2026** Meta's terms bar "AI providers" from offering **general-purpose AI assistants** on it. Only bots for a specific business function are allowed.
- **WhatsApp Desktop for Windows** moved from native UWP to a **WebView2 (Chromium) wrapper**. It was in beta from July 2025 and reported in place by Nov 2025. Its UI is now a Chromium page, so Fyx's browser-UIA code can likely read and paste into it **(not confirmed on stable)**.

### Options, from safest to riskiest

| Option | How | License | Terms risk | Fit |
|---|---|---|---|---|
| Draft in Fyx, person copies | Fyx writes. Person pastes and sends. | n/a | none | Always available |
| **Click to Chat link** | `https://wa.me/<number>?text=<urlencoded>` opens the chat with the **draft in the box**. "Works on both your phone and WhatsApp Web." | official | none | Best for "message X about Y". Needs the number. |
| **Paste into the open chat** | When the person presses a Fyx button, Fyx puts the draft in WhatsApp Desktop's message box (clipboard + Ctrl+V, or UIA value). **Never presses Enter.** Reads only the visible messages, only on that press. | n/a | low (a person sends every message) | Best for "reply to this chat" |
| **WhatsApp Business app built-ins** | Greeting message, away message, quick replies (typed with "/") | official, free | none | The safe "auto-reply" for shop owners. Fyx can help write them. |
| whatsapp-web.js | Puppeteer drives WhatsApp Web | Apache-2.0 | **high** (unofficial client + automation) | Also needs a Chromium. Holds a full session to the account. No. |
| Baileys | Socket-level WhatsApp Web protocol | MIT | **high** | Same. Its session files can read every chat. No. |
| WhatsApp Cloud API | Official HTTP API | Meta terms | none for businesses; **general AI assistants barred since 15 Jan 2026** | Not for personal numbers. Not for Fyx-as-assistant. |

### Recommendation for Fyx

- **Draft-only, person presses Send. Always.**
  1. "Reply to this chat": read the visible chat only when the person presses the button. Keep it on the device. Write the draft (model only on that press). Paste it into the box. Never press Enter.
  2. "Message Riya that I'm late": open `wa.me/<number>?text=...` with the draft.
  3. Auto-replies: point small-business users to the **WhatsApp Business app's away and greeting messages**. Fyx writes the text. Do not build Fyx-run auto-sends from a personal number.
- If the owner still wants an opt-in auto-reply later:
  - Keep it to people who messaged first.
  - Human pace (a few a day, random delays).
  - A clear "this may get your number banned" warning.
  - **Not recommended:** it still breaks the "auto-messaging" clause, and India's ban numbers are large.

Links:
- whatsapp-web.js <https://github.com/pedroslopez/whatsapp-web.js>. Baileys <https://github.com/WhiskeySockets/Baileys>
- WhatsApp Terms <https://www.whatsapp.com/legal/terms-of-service>. India monthly reports <https://www.whatsapp.com/legal/india-monthly-reports>
- Ban news: <https://ground.news/article/whatsapp-bans-5978-lakh-accounts-in-india-in-march-2026>, <https://www.sakshipost.com/news/technology/whatsapps-big-crackdown-over-44-lakh-indian-accounts-banned-483728>
- Click to Chat <https://faq.whatsapp.com/5913398998672934>
- Business app automation <https://whatsappbusiness.com/resources/resource-library/automation-101-whatsapp-business-app/>
- Cloud API pricing <https://developers.facebook.com/docs/whatsapp/pricing>
- AI-provider ban <https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform/>
- WhatsApp Desktop on WebView2 <https://www.windowslatest.com/2025/07/21/whatsapp-for-windows-11-is-switching-back-to-chromium-web-wrapper-from-uwp-native/>

---

## 6. YouTube ad-skip speed

### Today in Fyx

- `lib/autopilot.js` looks every ~0.9 s while a YouTube tab is in front. The gap grows to 4x the last look's time, up to 4 s.
- `uia.ps1 Skip-Fast` finds the player once (cached up to 60 s). It fetches its buttons' names in one cache request (~0.1 s) and presses an enabled button named "Skip"/"Skip ad".
- After a press it waits 3.5 s.
- The owner says: the skip lags "until we take the pointer towards the skip button".

### How extensions do it (inside the page)

- **Ad state:** the player (`#movie_player` / `.html5-video-player`) gets the class **`ad-showing`** during an ad. Scripts watch it with a MutationObserver on class changes, or check it on `durationchange` / `playing` events.
- **Skip button classes** have changed over time:
  - `.ytp-ad-skip-button`
  - `.ytp-ad-skip-button-modern`
  - `.ytp-skip-ad-button` (id starts with `skip-button`)
  - Older: `ytp-ad-skip-button-text`
  - Userscripts add new ones each time YouTube changes the player.
- **Watching:** a 2020 guide found that polling every **300 ms** was cheap and often simpler. The skip button can be in the DOM before it is shown, so watching only for added nodes misses it. You have to watch attributes or re-query.
- **Seeking instead of clicking:** many scripts set `video.currentTime = video.duration` (or duration − 1), often with mute or a fast playbackRate. That is ad tampering:
  - YouTube fights ad blockers.
  - It has tested **server-side ad insertion** (June 2024), where the ad is part of the stream and seeking it away doesn't work.
  - Fyx's rule ("press the page's own buttons the way the person would") already excludes it.
- **Untrusted clicks:** a forum answer says YouTube ignores script clicks (`isTrusted = false`) and that only `chrome.debugger`-style input is trusted **(not confirmed; anecdotal)**. A UIA Invoke from Fyx goes through the browser's accessibility action, not a page script.

### What a desktop app can do from outside the browser

1. **Look fast only while an ad is on.**
   - The first look that sees ad signs in the player switches to ~200-250 ms looks until Skip is pressed or the signs go away.
   - Ad signs include a disabled or countdown "Skip" button, an "Ad"/"Sponsored" label, or "Visit advertiser". Exact names vary by language.
   - With no ad, look every 2-3 s. This costs less than today's steady 0.9 s, yet reacts faster when it matters.
2. **Hit-test the Skip spot.**
   - The Skip button sits at the player's bottom-right, above the progress bar. Fyx already caches the player's rectangle.
   - One `ElementFromPoint` at that spot is one cheap call. It is also exactly what a moving pointer does.
   - That fits the owner's report that it works when the pointer goes there.
   - Hypothesis: Chromium's accessibility tree for that spot is refreshed by hit-tests. Chromium now turns accessibility modes on step by step ("progressive accessibility") based on which UIA calls a client makes **(not confirmed for this case; measure)**.
3. **UIA events instead of polling.**
   - Chromium raises a UIA event only when a client has registered for it (its source checks `HasEventListenerForEvent`).
   - Register StructureChanged and PropertyChanged (Name, IsEnabled, IsOffscreen) handlers on the player element. On any event, run the cached player look.
   - Which events Chromium fires when the Skip button appears is **not confirmed**. Test it.
   - A cheaper variant is a WinEvent hook (`SetWinEventHook`, out-of-context) for SHOW, NAMECHANGE and REORDER events from the browser's process, heavily filtered **(not confirmed)**.
4. **Optional companion extension (fastest).**
   - A tiny MV3 content script for Chrome and Edge.
   - A MutationObserver on `#movie_player`'s class plus attributes in `.video-ads` queries the skip selectors and presses Skip once it is visible.
   - Reaction is in milliseconds, at almost zero CPU.
   - Costs: a store listing per browser, selectors that break about yearly, YouTube's possible untrusted-click filtering, and one more thing for the person to install.
5. **Closed doors:**
   - CDP into the person's own Chrome: since **Chrome 136** (blog, 17 Mar 2025), `--remote-debugging-port` is ignored on the default profile.
   - Screen OCR polling: too heavy.

### Recommendation for Fyx

1. **Adaptive cadence** (slow with no ad, ~250 ms while an ad shows) plus a **hit-test at the Skip spot** before the full player scan. Both fit in today's `uia.ps1` and `autopilot.js` with no new tools. Measure time-to-skip on 20 real ads.
2. Then try **UIA event subscription** on the player. In the C# UIA3 helper from section 3 this is much easier than in PowerShell.
3. Keep the **extension** as a later option for people who want instant skips. Still press only Skip, never seek, mute or block.

Links:
- Extensions and scripts: <https://github.com/squgeim/yt-ad-autoskipper> (GPL-3.0, don't copy), <https://www.github.com/szepeviktor/fast-forward-youtube-ads>, <https://greasyfork.org/scripts/479557-youtube-ads-skip/code>, <https://greasyfork.org/scripts/571672-ytadskip/code>, <https://dev.to/penge/chrome-extension-that-skips-youtube-ads-steps-how-to-create-it-3ibp>
- Trusted-click discussion <https://community.latenode.com/t/javascript-not-working-to-automatically-press-skip-ad-button-on-youtube/26128>, <https://groups.google.com/a/chromium.org/g/chromium-dev/c/94t2J_Jylyw>
- SSAI <https://adguard.com/en/blog/youtube-server-side-ad-insertion.html>
- Chrome 136 debug port change <https://developer.chrome.com/blog/remote-debugging-port>
- Chromium accessibility state (progressive accessibility) <https://chromium.googlesource.com/chromium/src/+/HEAD/content/browser/accessibility/browser_accessibility_state_impl.cc>
- UIA event raising <https://chromium.googlesource.com/chromium/src.git/+/main/ui/accessibility/platform/ax_platform_node_win.cc>

---

## What to measure first (before building anything above)

1. **Spelling:** one test set (typos, Hinglish lines, names, email grammar). Compare lib/spell, Harper, nspell and windows-spellchecker. Count catches, right fixes, wrong changes and ms.
2. **Forms:** one real Greenhouse, Lever, Ashby and Workday form each. Record fields filled right before and after the trusted-input and react-select changes.
3. **Desktop:** time `read` on 3 apps (a Chromium app, a WinForms app, Office) with PowerShell UIA2 vs a FlaUI UIA3 helper.
4. **YouTube:** time from Skip becoming clickable to Fyx pressing it, over 20 ads, for today's loop, adaptive cadence and hit-test.
