# Outside upgrade notes: the verdict (15 Nov 2026)

The owner pasted upgrade notes from outside sources (a six-layer architecture, eight tools to research, an eight-phase master instruction) and asked whether they give the right direction. Ten technologies were checked against the code and the measured runs, then judged. The implementation spec that follows from it is [0.7.0-quality-spec.md](0.7.0-quality-spec.md).

### 1. The answer

**Partly.** The notes have the right overall shape: learn from good references, understand the product, build from one design system, check the result in a real browser, prove it before saying it's done, and don't rebuild what already works. But roughly 70-80% of that is already built in FreeAgentCoder, and the notes were written for a product with paid frontier models and no token limit. They suggest heavy tools, a screenshot-to-vision loop and longer instructions for the agent to read. They never mention free-tier token budgets, the measured runs or the release check. They also point at the cream-and-orange jewellery look you already rejected. Treat them as a checklist of gaps, not as the plan.

### 2. The ten technologies

Eight of these came from the notes. axe-core and Lighthouse were also checked, as the standard yardsticks for the notes' "accessibility" and "visual QA" asks. **None of the ten should be added as a dependency.** Seven are worth borrowing as an idea only, and three should be skipped.

| Technology | In generated apps | In the extension | Why (licence) |
|---|---|---|---|
| UI UX Pro Max | No: a design-time tool, nothing ships with the app | No: not bundled, not called | Adds ~3.6 MB, needs Python, uses ~4K+ tokens per design task, gets cut at the 12,000-character skill limit, and its defaults push glass, dark OLED and gradients. Worth taking: its product-type rows that fit the no-gradient rule, and a few UX rules turned into checks. (MIT) |
| Penpot (+ its MCP) | No: a design canvas, nothing to install | Don't bundle; a user can already add `localhost:4401/mcp` through the MCP config | Needs a browser tab kept open with a plugin connected, plus frontier/vision models. Remote mode sends designs to penpot.app, and self-hosting means 8 containers. The design engine already covers about 90% of what we'd use it for. Skip. (MPL-2.0) |
| shadcn/ui | Don't install; copy its patterns into `ui.tsx` | Skip: the chat panel isn't React | Its `--accent`/`--muted` mean something different from ours (menus would hover in the brand colour), `init` rewrites the theme, the CLI is 67 MB plus a network fetch, and its default building block changed in July 2026. Worth taking: Dialog/Sheet, Select, DropdownMenu, Tabs, Tooltip, Toast, data table and date picker, rebuilt on our tokens. (MIT; cva Apache-2.0, lucide ISC) |
| Playwright | Only when the person asks for end-to-end tests, set to the installed Edge/Chrome | Don't bundle; teach the page helpers its locator names and harden the existing MCP entry | It mostly repeats BrowserPipe, check_page, test_app and browser. playwright-core alone adds ~14 MB and is only promised to work with its own downloaded Chromium (272-428 MB). (Apache-2.0) |
| Storybook | No | No | Adds ~72 MB (minimal) to ~113 MB (recommended) to a 90 MB app and ~2 minutes of install. Every component needs a story file the model has to write. Telemetry is on by default, and screenshot testing runs on Chromatic's cloud. Worth taking: a kit page, and saved release-check screenshots to compare against. (MIT; the Chromatic service is commercial) |
| Style Dictionary | No | No | ~58 MB and 106 packages, needs Node ≥22, and has no Tailwind 4 output. `composeScheme` → `schemeCss` → `@theme` already is the single token source. Skip. (Apache-2.0) |
| screenshot-to-code | No: it writes one CDN HTML file, not our Vite/kit app | No | Needs a Python backend and Chromium, defaults to paid models, its hosted version sends screenshots to a third party, and it makes two full-page image calls after every edit. Worth taking: its copying rules, and one optional look at the result at the very end. (MIT) |
| OpenPage | No | No | Single author, abandoned since 7 Mar 2026. It has gradient hero variants and a Play-CDN export, and it sends prompts off the computer through a hosted Gemini route. Our section library already does more (83 sections against its 19 blocks). Skip. (MIT) |
| axe-core | No: no test runner in the starter, and its React wrapper doesn't support React 18+ | Not now. Add two small probes, and run axe once as a dev-only check to measure what we still miss | check_page already catches 4 of the 6 most common failures. It misses low text contrast (83.9% of pages) and unlabelled inputs (51%). Bundling it would add ~180 KB, its run time is unmeasured, and its output needs heavy trimming for free models. (MPL-2.0) |
| Lighthouse | No: point users to the DevTools panel | No: ~163 MB, needs Node ≥22.19, and needs an open port | The real scores are already available opt-in through the catalog's Chrome DevTools MCP. Worth taking: a few more checks in check_page (contrast, labels, heading order, oversized images, LCP/CLS on a built preview). (Apache-2.0; its axe-core is MPL-2.0) |

### 3. What to take, what to leave, what they miss

**Take (each one fits inside a module we already have):**
- **Phase 7, keep the architecture.** Fully agree: no new subsystems and one writer at a time. Use the notes' six layers as a map of where the gaps are, not as a rebuild.
- **Phase 4, the kit gaps.** These matter most:
  - The desk family's own parts: a frame with a top bar in the accent, a white WORKSPACE sidebar, a help card and Settings last; ProductCard; BillCard with steppers and totals; AttentionList.
  - PageHeader's eyebrow in `text-detail` instead of `text-muted`.
  - Accessible versions of Dialog/Sheet, Select, DropdownMenu, Tabs, Toast and a data table, copied from shadcn's patterns onto our tokens.
  - tailwindCheck naming our class when a model writes a shadcn habit (`bg-primary` → `bg-accent`, `text-muted-foreground` → `text-muted`, `bg-card` → `bg-surface`).
- **Phase 3, get the engine's choices right.** `referenceFor()` picks by a hash of accent, font and radius and ignores the brief. So a travel app can get the Learning recipe and a developer tool can get the fitness-photo recipe. Score each reference's "fits" text against the brief instead (zero tokens). Add a code check after each write for raw hex/rgb, arbitrary colours, inline styles and gradients (proposed on 6 Nov, never built).
- **Phase 6, more checks in the browser we already drive:**
  - The cohesion check already designed in design-engine-2026-11.md §4 (font families, saturated hues, card radii, gradient behind a KPI, mixed dark and light surfaces, text under 4.5:1).
  - Rendered text contrast and unlabelled inputs (the axe/Lighthouse lesson).
  - A tablet width, because the brief says "laptop or iPad".
  - Keyboard focus, and 44px touch targets (from UI UX Pro Max's UX rules).
- **Phase 1, finish the references.** Save the 9 owner dashboards that are still missing and sample their colours to replace the "~" guesses. Add spacing, shadow and density fields to DesignReference. Retire the set-2 "glass, rich gradient, neon" rules your 15 Nov bar overruled. Index `future-ui-references/`.
- **Playwright, the cheap part:** add `getByRole`/`getByLabel`/`getByText`/`getByPlaceholder`/`.first()`/`.nth()` to the page helpers. Release-check run4 wasted a retry on "page.getByRole is not available" and its browser flow ended blocked. Run9 failed on a `text=` match that hit several elements. Also give the catalog's Playwright MCP entry `--isolated`, a pinned version and `--browser msedge`.
- **Non-negotiables:** they're already enforced in code (proof row, summary facts, honesty, scriptProvedNothing). Add one line to the final reply naming the family, the reference and why it fits.

**Leave:**
- **The "recommended settings"** (Opus 5.5, Extra High, Ultracode). They describe the developer's own session, not what users run.
- **Every tool as a dependency.** Each one breaks the 2.2 MB package, the no-browser rule, the privacy rule or the free allowance, as the table shows.
- **A screenshot-vision loop at three widths on every build.** It spends the free vision allowance (Gemini is about 20 reads per model per day). Model-driven product classification adds a call to every build, when the 15 Nov misreads were fixed with free rules.
- **More docs for the agent to read** (component registry, token spec). AGENTS.md and the playbooks are resent every step, so each paragraph is paid 100-250 times.
- **"Jewellery inventory = warm ivory + muted orange", and References A and B.** That cream-and-orange screen is our own BEFORE build. The desk family's avoid list says "orange or yellow pages". Your real reference is ChatGPT's 1 Dash Gram desk: deep green #1d3b30 and gold #c6a76a on a green-tinted page.
- **Blanket bans on glass and big radii.** crm-frosted and wellness-soft are frosted, and coral-analytics and wellness-soft use radius 22-24, and you chose those. Keep the code's rule: calm unless the brief asks.
- **"No destructive changes without review".** It's broader than your hands-off rule. Deletes you asked for are undoable and need no second OK. Pushing and deploying are never done unasked.
- **"New research".** shadcn, Storybook (via Bolt) and Playwright-style self-testing were already weighed on 6 Nov (0.6.9-research.md).

**What they miss that matters most:**
1. **Tokens.** The last real jewellery-desk run took 5.36M tokens and 252 steps, about 7-8 times the 700K aim for brief-1gram. Each step carries about 18-19K tokens of fixed context, so 700K leaves room for only about 35-40 steps (my arithmetic, not measured). The plan has to remove steps, not add checks the model must read.
2. **Where the steps go.** The model hand-writes parts the kit lacks, re-reads the same file (one 526-line file was read 53 times and edited 17 times), and runs 12 builds in one task. The 4f33e21 fixes for this are not yet measured on a real build.
3. **The release check is the only accepted proof.** brief-1gram and shop-desk are judged side by side with ChatGPT's desk, each with token, minute and pause limits, and each change is measured on its own.
4. **Free-quota reality.** Runs make 32-53 model switches, models hit "every model is cooling down", and the one-writer rule exists because of quotas.
5. **Gradients still in our own kit.** AreaChart's fill is an SVG linearGradient, and the editorial band paints every editorial-luxe sidebar.

### 4. The direction, merged: six moves, in order

Every move here costs no extra model call and goes into an existing module. Each is measured alone against the one before it.

1. **Measure where we stand.** Re-run brief-1gram and shop-desk on today's code, since the 4f33e21 re-read and web-guide fixes are untested.
   *Measured by:* tokens, steps, minutes, reads per file, "old_string not found" count, builds per task, and a side-by-side screenshot against ChatGPT's desk. This is the baseline everything below is compared with.
2. **Give the kit the parts models keep hand-writing.** The desk frame, ProductCard, BillCard, AttentionList and the eyebrow in `text-detail`. Then Dialog/Sheet, Select, DropdownMenu, Tabs, Toast and a data table on our tokens (shadcn patterns, MIT notice kept), plus tailwindCheck's habit translations.
   *Measured by:* tokens and steps on brief-1gram against the baseline, the number of component files written outside the kit, and the side-by-side against ChatGPT.
3. **Make the engine's own choices right.** Remove the kit's gradients (AreaChart, the editorial band in sidebars). Pick the reference by "fits" instead of by hash. Save and sample the 9 missing owner references and retire the set-2 glass/gradient/neon rules. Add the one-line "why this look" to the final reply.
   *Measured by:* unit tests that each family's reference fits the brief (for example, travel never gets fitness), zero gradients in generated `src/`, and release-check screenshots. Token use should not rise.
4. **Add the design adherence and cohesion checks.** After writes, flag raw colours, arbitrary values, inline styles and gradients. In the browser, check computed styles: font families, saturated hues, card radii, mixed dark and light surfaces, rendered text contrast and unlabelled inputs. Results come back like a type error, capped like today's quality notes.
   *Measured by:* how often each check fires and gets fixed across the release-check scenarios, and a one-time dev-only axe run (not shipped) counting serious problems check_page still misses.
5. **Check the page at the size the brief asks for.** Add a tablet width (about 820 or 1024 px), keyboard focus, 44px touch targets and heading order to check_page, reporting only problems.
   *Measured by:* fires and fixes on brief-1gram ("laptop or iPad") and shop-desk, the extra check time in seconds, and no rise in tokens.
6. **Stop wasted browser steps.** Add Playwright's locator names to the page helpers, and harden the Playwright MCP entry (`--isolated`, pinned version, installed Edge).
   *Measured by:* re-running the run4 full-stack and run9 extend scenarios and counting the retries and blocked flows that remain.

**Later, only on a trigger:**
- When a screenshot is attached: sample its palette locally, add screenshot-to-code's copying rules, and allow at most one optional vision look at the very end, measured before and after.
- A DTCG tokens file or a Penpot catalog entry only when users actually bring Penpot or Figma files.

None of these gains is measured yet. Each needs its own before and after.
