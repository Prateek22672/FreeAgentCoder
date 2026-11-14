# The design engine: apps that look of a piece

Written 14 Nov 2026 after the owner compared two outputs of the same brief. ChatGPT's "1 Dash Gram · Jewellery Desk" looked calm, sleek and of a piece. FreeAgentCoder's expense tracker looked "vibrant and hard, like cut pieces from different places stuck in one place".

The aim: on the same brief, FreeAgentCoder's app is equal or better on the look, measured, not claimed.

## 1. What ChatGPT did (read from its CSS, `1-Dash-Gram-Fixed-React-Demo.zip`)

| Part | Its choice |
|---|---|
| Type | Two families. **Playfair Display** (600–700) only for page titles. **DM Sans** for everything else. Small, exact sizes. Eyebrows are 9–10px, bold, letter-spaced 1.6px. |
| Colour | Two brand colours. **Deep green #1d3b30** for actions, the current item and the top bar. **Gold #c6a76a** only for small details (eyebrows, the sparkle, the brand mark). |
| Neutrals | All tinted toward the brand: page #f6f7f4, ink #202b26, muted #7b847e, lines #e8eae5, wells #f3f4ef. |
| Surfaces | One card everywhere: white, 1px tinted border, 12–13px corners, almost no shadow. Icon chips (31px, 9px corners) on a soft tint. |
| Page grammar | Every page has the same head: eyebrow, serif title, one-line subtitle, and one primary action on the right. |
| Charts | One green in steps. The bar for today is the strongest, the rest lighter. |
| Product art | Emoji on a soft cream gradient, its category in small caps, details in a line under the art. |

Why it works: **few decisions, repeated everywhere.**

## 2. What ours did wrong (the expense tracker, 14 Nov)

- **KPI tiles in four colours.** `KpiTile` drew each tile in another chart colour, deepened to a gradient. *Fixed 14 Nov: one calm card with a soft accent chip.*
- **Charts in a rainbow.** Chart series sat at hue +0°, +150°, +215°, +60° and +300°, at full strength. *Fixed 14 Nov: the accent in steps, a neighbouring hue and one quiet counter-tone.*
- **A dark glowing sidebar beside a light page.** Two looks met in one screen.
- **Glow and glass as defaults.** Loud looks were picked even for calm subjects. *Fixed 14 Nov: only when the brief asks for neon, glass, futuristic, gaming, crypto or vibrant.*
- **A landing page from somewhere else.** A black hero ("Do the work, not the busywork") with stock photos, for an expense tracker.
- **The wrong family for a shop's back office.** Jewellery maps to editorial-luxe: a storefront style with terracotta or red and 0–4px corners. A shop's back office needs a quieter, rounded desk.

## 3. The engine: rules every generated app follows

1. **One brand pair.**
   - A deep primary for actions, the current item and an optional top bar.
   - A small detail colour for eyebrows, a mark and highlights, used on under 5% of the screen.
   - Never more than three hues on a screen, status colours included.
2. **Tinted neutrals.** Page, surface, wells, lines, muted text and ink all come from the primary's hue at low chroma. *Already so for page and lines; extend to ink and wells.*
3. **Two type families.**
   - A display face for page titles only: serif for editorial, warm and desk families; a geometric sans for SaaS.
   - One humanist sans for the rest.
   - A fixed scale, and a fixed eyebrow style (small caps, letter-spaced, the detail colour).
4. **One card.** One radius per app (desk 12px, editorial 2–4px, SaaS 16px), border first, shadow light. Every panel, tile, product and modal uses it.
5. **One shell.**
   - The sidebar has the same surface as the page.
   - A dark top bar only in the primary.
   - Dark and light never meet in one screen, except in the night family, where everything is dark.
6. **One page head.** Eyebrow, title, one-line subtitle, one primary action. `PageHeader` exists: make every generated page use it.
7. **Charts and KPIs in the accent family.** *Done.* Today's or the current item's bar is the strongest step.
8. **Art without photos.** An emoji or a Lucide icon on a soft gradient well in the detail colour, with the category in small caps. Stock photos only on a marketing page, and only when they fit the subject.
9. **A new family, "desk",** for back offices: point of sale, inventory, clinic front desk, school admin.
   - Light, deep green, navy or aubergine primary, with a gold, brass or sand detail.
   - 12px corners, a serif display with DM Sans or Manrope, a top bar in the primary.
   - It wins over editorial-luxe when the brief is about running the business (billing, stock, inventory, appointments, staff), not selling to the public.

## 4. Proof: a cohesion check, decided by a tool

After a build, `check_page` reads the computed styles of every page in the browser and fails when any of these is true:

- more than two font families (plus mono);
- more than three saturated hues;
- more than two card radii;
- a gradient behind a KPI;
- dark and light surfaces side by side;
- text under 4.5:1.

A failure goes back to the agent with what to change, like a type error. It runs only on apps built from the kit, so hand-made sites are not judged by kit rules.

## 5. Measuring it

- **The owner's brief, word for word,** is now the release-check scenario `brief-1gram`. Run it, take the same screens as ChatGPT's (dashboard, billing, pricing, mobile), and put them side by side. The owner judges, and the cohesion check must pass.
- The rotating concepts (`shop-desk`, `clinic-bookings`, `quiz-maker`, `chatbot`) get the same screens.
- **Tokens:** `brief-1gram` aims at 700K and 20 minutes. It is a front end only, with no server.

## 6. The agent's own panel: fonts like Claude's

The owner likes the fonts Claude uses. Claude's own faces (Anthropic Sans and Serif, before them Styrene and Tiempos) are not licensed for us. The closest open pairs:

| Option | Headings | Body |
|---|---|---|
| A (closest feel) | Source Serif 4 | the editor's own UI font, as now |
| B | Newsreader | Inter |
| C | Fraunces (soft) | Geist |

Any of them would be bundled in the extension under its OFL licence, never loaded from the web. Headings means the welcome title, card titles and the plan, not chat text, which stays in VS Code's font so it reads like the editor. **The owner picks.**

## 7. Order of work

1. *Done 14 Nov:* calm KPI tiles, one-family charts, calm looks unless asked, the `brief-1gram` scenario.
2. The "desk" family and its domain words.
3. Tinted ink and wells; one radius per app; the shell rule (no dark sidebar on a light app).
4. Every generated page through `PageHeader`; the eyebrow style.
5. The cohesion check in `check_page`.
6. Run `brief-1gram`, compare with ChatGPT's screens, fix what is short, run again.
7. The panel fonts, once the owner picks.
