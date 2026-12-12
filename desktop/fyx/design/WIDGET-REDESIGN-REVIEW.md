# Fyx widget: design review and redesign proposal (12 Dec 2026)

Written for the owner. **Analysis only: no widget code has been changed.** Nothing below is built until you pick a direction.

What this is based on: the widget as it is today, drawn by Fyx itself in its Glance layout (the six-part one you described), in `C:\My Projects\fac-tests\manual-tests\2026-12-12-bar-dot-chat-fixes\pictures\` (`widget-glance-dark-before-redesign.png`, plus Bento and the light look for comparison), your six reference pictures, and the two pasted briefs. The glance layout is `ui/layouts.js`, its stack is `ui/stack.js`, its look is in `ui/app.css`.

One honest note on the second pasted answer (the one that scored it 8, 7, 6, 7, 7, 7): it was written without the real widget in front of it, and a few of its points are not true of the build. The stats tiles are already neutral glass with coloured numbers, not bright coloured tiles; the "vertical dots" are the stack's page dots (the card turns itself, and a swipe or scroll goes to the next), not a stray control. Where I agree with it I say so; the scores below are my own.

---

## A. Where the widget is today

### Scores (out of 10, plain)

| | Score | Why, in one line |
|---|---|---|
| Overall appearance | 7 | A real product, not a pile of cards: warm glass, one clear shape language |
| Premium feel | 6.5 | Glass is right; weight is not: almost everything is bold white |
| Arrangement | 7.5 | The six parts are in a sensible order and nothing overlaps |
| Visual hierarchy | 5.5 | The weakest score. Greeting, mail title, task title and the clock are all about the same size and weight; the loudest things on screen are the red "Urgent mail" pill and the white Talk button, which are not the most important things |
| Typography | 6 | One family (Inter) used well, but 4 or 5 bold sizes between 17 and 24 px; no quiet middle |
| Readability and contrast | 6.5 | Fine on a dark wallpaper; on a warm red/orange one the pink meta line ("Interview · tomorrow 10:30 AM") and the grey "What shall we do today?" fall under comfortable contrast |
| Glass | 7 | Real blurred wallpaper behind, which is better than most; but every card has the same fill, so glass does no work for hierarchy |
| Spacing and proportions | 7 | Even gaps; the greeting row is the one cramped spot (title wraps to two lines while a big clock sits beside it) |
| Consistency | 7 | Radii and gaps agree. Pills do not: "All 3", "See all · 3", "New", "Done", "Urgent mail" are five different pill styles |
| Interaction clarity | 5.5 | You cannot tell what is pressable. The page dots say nothing about how many pages or what is next; the 2x2 numbers look like labels, not buttons; the green dot on VS Code says nothing |
| Desktop usability | 7 | Right size, stays on the home screen, never floats over apps |

### Keep
- The six parts and their order. The shape language: round cards, one outer radius, small inner radius.
- Real wallpaper blur, with the wallpaper-aware scrim (`--scrim`).
- The Talk action in the middle of the dock; the 2x2 as the "numbers" part (small, honest, from real data).
- The mail card's red edge on the first item (it says "this one matters" without a word).
- Inter as the one family; no gradients on the cards themselves.

### What feels crowded or unfinished
1. Two things shout, and they are the wrong two. The red **Urgent mail** pill in the header and the white **Talk** button are the highest-contrast marks on the screen. The mail itself, the thing you want to read, is mid-weight.
2. **Greeting and clock fight.** "Hi Maya, I kept things tidy." wraps to two lines and the 8:29 PM beside it is as large as the greeting. In the header the time also appears (the older layouts repeat it). One of the two should be quiet.
3. **Everything is bold.** The sub-line "What shall we do today?" is bold white. Card titles, button labels and numbers are all 600 to 700. When all of it is loud, none of it is.
4. **The page dots** (a vertical column on the right of Mail and Up Next) do not say how many pages exist, which is current, or that a scroll or swipe turns them. A new person reads them as a broken scroll bar.
5. **Five pill styles** for what is one idea: a small action on a card.
6. **Words get cut.** In the Bento layout "Urgent mail" shows as "Urgent mai", and its big card's title ("Interview for the SDR role, tomorrow") is clipped on its second line. Your rule is that words are never cut.
7. **Four colours in the 2x2** (red, blue, green, orange) with no stated meaning, next to the red urgent pill and a red edge: red means three different things.
8. **The mail card is the tallest part but shows the least.** Two rows of a 20 px title, a meta line and an "x" each; no sender, no preview line.

### The change that will lift it most
Give the screen **one loudest thing**, and let everything else step down from it. Today the order of loudness is: Urgent pill, Talk, mail title, greeting, clock. It should be: the one thing that needs you (the mail, or the overdue task), then Talk, then the greeting, then the rest.

---

## B. The six parts, one by one

### 01 Identity and status bar
- **Now:** logo tile, "Fyx", a red "Urgent mail" pill with a dot, then settings, minimise, more. All the controls are the same weight.
- **Good:** compact; the pill is the one place status lives.
- **Wrong:** the pill is the loudest thing on screen all the time; the logo tile is 40 px and white, brighter than anything near it.
- **Redesign:**
  - Logo tile 32 px (matches the new 18 px writing dot's proportions), same real mark.
  - Status pill is *state*, not *alarm*: no mail, nothing shown (or a quiet grey dot); 1 or more important mails, a small blue "1 new" pill; red only when something is urgent (an exam, interview or fee due within 24 hours), and then it shows a count and the word once, not "Urgent mail" for ever.
  - Agent working: the existing "Working" pill stays, in the orange-to-indigo of the agent (it already is).
  - Settings, minimise, more: 16 px outline icons, 60% white at rest, 100% on hover with a soft round highlight; 8 px apart. More becomes one overflow menu that holds minimise.
- **Type:** brand 14/18 semibold; pill 11.5/16 medium.
- **Overflow:** pill never cut; if too long it drops to the count only ("2").
- **Direction:** a calm bar, with at most one coloured mark in it.

### 02 Greeting and overview
- **Now:** two-line bold greeting at 20 px, a second bold line, a 24 px clock at the right.
- **Good:** warm, personal, the agent's voice ("I kept things tidy") is exactly right.
- **Wrong:** greeting wraps; the clock competes; the second line is bold; the overdue reminder (when there is one) is squeezed into a third line.
- **Redesign:**
  - One row: greeting at 20/24 semibold on the left, **clock moves to the header's right** (where the time already is in other layouts) and leaves the card. The card becomes only the voice.
  - Line two at 13/18 regular, 64% white: the one useful sentence ("2 things today. The interview is tomorrow at 10:30.").
  - A **single warm gradient** behind this card only, taken from your reference 1 (orange into pink into indigo, soft, low saturation, the Fyx logo's own orange as the start). It is the one place colour lives, so the card reads as "Fyx talking", not "another notification".
  - If something is overdue: a small amber pill under the sentence ("1 overdue: Placement reminder") that opens that task. Never red.
- **Type:** 20/24 semibold, 13/18 regular.
- **Overflow:** the greeting never goes past two lines; the sentence ends in a full word, never cut.
- **Direction:** the calmest card, and the only one with a gradient.

### 03 Important mail
- **Now:** "MAIL · 1 NEW", All 3, two rows with a 20 px title, a red or grey edge, an "x", and page dots.
- **Good:** red edge on the first row; title on top, category and time below.
- **Wrong:** title too big for the width; no sender; dots unexplained; "x" far from the words it dismisses; no way to see what the mail says without opening it.
- **Redesign (after the layout in your fourth picture, which is right):**
  ```
  IMPORTANT MAIL   1 new                    View inbox →
  | Gentle reminder: JTP online test (in campus)
  | Monday · 14 Dec · 1:00 PM
  | Exam · Campus placement             Dismiss   Open mail ↗
  ```
  - One mail at a time at 15/20 semibold (two lines at most, then a full-word end).
  - Date line 12/16 in the urgency colour (amber when within 3 days, red within 24 hours, neutral otherwise). This is where red lives.
  - **Replace the vertical dots with "1 of 3" and two small arrows**, shown on hover and on the first look; the card still turns itself every few seconds when you are not hovering, and stops when you are. A thin peek of the next card at the bottom edge says "there is more".
  - Dismiss and Open mail sit on the card's last line, text buttons, not pills. "New" becomes a 6 px blue dot beside the title.
  - Agentic touch: an "Ask Fyx" text link on hover (reply, summarise, add to calendar). Only an explicit press sends the mail's text anywhere (your privacy rule stays).
- **Type:** label 10.5/14 semibold caps; title 15/20; meta 12/16.
- **Direction:** the most important card on the screen, but a quiet one: edge, title, date. Urgency is carried by a 3 px edge and one coloured line, not by size.

### 04 Up Next
- **Now:** "UP NEXT", "See all · 3", a bold two-line title, time, a white Done pill with a ring, vertical dots.
- **Good:** the one action (Done) is present; time shown.
- **Wrong:** Done is the heaviest button on the card (white filled with a black ring); title large; dots again; no sense of priority or overdue.
- **Redesign:**
  - Title 15/20 semibold, one line of description at 12/16 below when there is one.
  - Left: a **ring checkbox** (22 px) instead of a "Done" pill. Press it: the ring fills green, the title gets a soft strikethrough, a short "Done" tick sound is NOT used (your no-sound rule); after 900 ms the next task slides up into the card. This is the "completed-state feedback" the brief asks for.
  - Meta line: "Today, 8:54 PM" in neutral; amber "Overdue 2 days" when late; a small "High" tag only when the person set a priority.
  - "See all · 3" becomes a text link "3 tasks →" in the top right.
  - Same "1 of 3" pager rules as the mail card.
- **Type:** as the mail card (one system).
- **Direction:** a task you can finish in one press, then it gets out of the way.

### 05 Numbers (the 2x2)
- **Now:** four small glass tiles: 3 to do, 3 mail, 1 done, 7 notes, in red, blue, green, orange.
- **Good:** small, honest (every number is read from real data), square, tidy.
- **Wrong:** four colours with no meaning; they do not look pressable; "done" is a count of something already finished and does not ask for anything.
- **Redesign:**
  - One tile fill for all four (the same glass, no per-tile tint). Numbers in white at 24/26 semibold, **tabular**, labels 11/14 at 60% white.
  - Colour only as a 6 px dot or the number's own tint when it needs you: to do (amber when anything is overdue), mail (blue when there is an unread important one), ready (green when Fyx has something finished waiting for your check), notes (neutral).
  - Each tile is a button: to do opens tasks, mail opens the inbox view, ready opens what Fyx has finished, notes opens notes. Hover raises the tile 1 px and brightens its fill 4%; the cursor is a hand.
  - The tile that has nothing to say goes quiet (45% white), so the eye lands on the ones that matter.
- **Type:** number 24/26 semibold tabular; label 11/14.
- **Direction:** a calm dashboard strip, not four buttons.

### 06 Dock
- **Now:** a capsule with VS Code (green dot), Talk (white filled pill), New task.
- **Good:** three actions that mean exactly what they say; Talk in the middle.
- **Wrong:** Talk is a bright white slab, the highest contrast thing on screen; the green dot is unexplained; the capsule is 56 px tall for three labels.
- **Redesign:**
  - Capsule 48 px tall; icons 18 px with labels at 11/14 only on hover for the two side actions (Talk keeps its label).
  - Talk: a solid but **quieter** fill (the Fyx orange at 90%, or white at 14% with a white icon in the dark look) so it is primary by position and by one accent, not by being white.
  - VS Code: the dot becomes "connected" (green) or "not connected" (grey) with a tooltip that says so.
  - Talk states: idle; listening (a soft ring pulses at the voice level, 1.2 s, nothing else moves); thinking (the ring turns slowly); speaking (a 3-bar level meter replaces the mic). Nothing glows when idle.
- **Type:** label 11/14 medium.
- **Direction:** a small instrument, not a headline.

---

## C. What the six references teach (and what not to copy)

| Reference | Take | Leave |
|---|---|---|
| 1. Warm gradient widgets, "9:41 AM", a white inner message card, folder tile | A single warm gradient hero, with a plain white message card set inside it; large thin numerals; generous radius (28 to 32 px) | The folder tile, "Book a call", the avatar: they belong to other products |
| 2. Apple glass widgets, calm, dark ink on light glass | Light glass with strong ink, a 1 px inner highlight on the top edge, soft long shadow; a coloured dot as the only status | The tiny second-level text (it is below readable on a desktop) |
| 3. Dark warm glass with a frosted white "Up Next" inner card | The inner card idea for Up Next: a lighter raised surface inside the dark glass for the one thing to do | The 3D tilt and the blurred depth (a desktop widget stays flat and sharp) |
| 4. The suggested mail layout | The layout wholesale: label + count + "View inbox", title, date, category, Dismiss and Open mail | The vertical-dots remark is already handled (pager above) |
| 5. Fyx bar over ChatGPT | A real bug list, not a style (see the fixes made the same day) | |
| 6. The F tile in WhatsApp | The cheap-looking tile, fixed: real logo at 18 px | |

---

## D. One design system for all six

### Type (Inter, already in the build)
| Role | Size / line | Weight |
|---|---|---|
| Greeting | 20 / 24 | 600 |
| Card title | 15 / 20 | 600 |
| Body | 13 / 18 | 400 |
| Meta | 12 / 16 | 500 |
| Label (caps, tracking .08em) | 10.5 / 14 | 600 |
| Number | 24 / 26, tabular | 600 |

Rule: **no more than two weights on any card**, and the heaviest is 600.

### Space and shape (4-point grid)
- Outer padding 12; gap between parts 8; card padding 14 horizontal, 12 vertical.
- Radius scale: window 28, card 20, tile 14, pill 999, icon tile 9. One radius per layer; inner = outer minus padding.
- Icon sizes: 16 (controls), 18 (dock), 22 (checkbox).

### Surfaces (three tiers, so glass does some of the work)
| Tier | Used by | Dark | Light |
|---|---|---|---|
| 0 ambient | header, dock | white 8% over blur 24 px | white 55% over blur 24 px |
| 1 card | mail, up next, numbers | white 12% over blur 28 px, 1 px top highlight white 16% | white 70% over blur 28 px |
| 2 hero | greeting | the warm gradient at 70% over blur 28 px | the same at 55% |

- Scrim: the existing wallpaper-aware scrim stays; add a **floor**: body text must reach 4.5:1 and meta text 3:1 against the worst colour under the card (measure with `lib/contrast.js`; if it fails the scrim steps up, never the text size down).
- Border: 1 px white 14% (dark) or black 8% (light). Shadow: `0 12px 32px rgba(0,0,0,.28)` once, on the outer window only; cards have none.

### Colour (each colour means one thing)
| Meaning | Colour | Used for |
|---|---|---|
| Fyx / agent | #D97757 (the logo's own orange), into indigo #5E5CE6 for the agent working | logo, Working pill, Talk, the greeting gradient |
| Mail | #0A84FF | new mail dot, mail count |
| Urgent | #FF453A | only a deadline inside 24 h, and only the date line and the edge |
| Overdue / soon | #FF9F0A | overdue tasks, deadlines inside 3 days |
| Done / connected | #30D158 | the filled ring, VS Code connected |
| Ink | white 100 / 72 / 48 % | primary, secondary, muted |

---

## E. Composition

Keep the Glance order and the width (about 534 px at 1x). Change proportions only:

```
[ F  Fyx  (status)               ⚙  ⋯ ]     48 px   (time moves here, right-aligned, quiet)
[ greeting + one sentence, gradient   ]     84 px   (was ~112)
[ IMPORTANT MAIL            1 new ... ]     124 px  (was ~205): one mail at a time
[ UP NEXT ...        ][ 2 x 2 numbers ]     104 px
[   VS Code     Talk     New task     ]     48 px   (was 56)
```
About 13% shorter overall, so the footprint shrinks instead of growing (your constraint 8). The mail card is shorter because one mail shows at a time with its sender and date, and the pager says how many more.

Wallpaper test, before anything is called done: bright photo, dark photo, saturated red/orange (the hard one in today's picture), plain white, plain black. Pass = body text 4.5:1 on all five.

---

## F. Three directions

| | 1. Glass Companion (refined) | 2. Quiet Paper | 3. Ambient Aura |
|---|---|---|---|
| Idea | What you have, with a clear loudest thing, three glass tiers, one gradient on the greeting | Opaque soft neutral cards, no wallpaper dependence, one accent | The whole widget tinted by Fyx's state (a slow gradient field behind the cards: calm orange, working indigo, alert red) |
| Strength | Smallest change, keeps your approved Apple-glass look, fits every wallpaper by the scrim floor | Best readability, simplest to build and test | The most distinctive; says "alive" without a word |
| Weakness | Still depends on the wallpaper, so it needs the contrast floor and the five-wallpaper test | Loses the glass you chose; looks like any panel | Highest risk of "permanent glow" (your constraint 5); costs CPU, and idle cost is something you have measured and watched closely |
| Risk to you | Low | Medium: reads as a downgrade | High |

**Recommendation: Direction 1, with one idea borrowed from 3:** the greeting's gradient shifts hue only on a state change (calm, working, needs you), once, over 600 ms, and then holds still. No loop, no glow, no extra CPU. This is the least change that gets to the look in your references while keeping every decision you have already made (Apple glass, no gradients on cards, readability first).

---

## G. How it would be built (only after you approve)

Order, smallest risk first, each its own change, each measured before the next:

| # | Part | What changes | Where | Measured by |
|---|---|---|---|---|
| 1 | Tokens | type scale, radii, three surface tiers, colour meanings | `ui/app.css` `:root` and the glance block | snapshot of all five wallpapers, contrast check with `lib/contrast.js` |
| 2 | Greeting | one row, clock to the header, gradient hero, overdue pill | `ui/layouts.js` greeting tile | snapshot, wrap test with long names |
| 3 | Mail | one at a time, "1 of 3" pager, text actions | `ui/layouts.js` mail tile, `ui/stack.js` | snapshot with 1, 3 and 0 mails; the self-turning timer unchanged |
| 4 | Up Next | ring checkbox, completed state, next slides in | `ui/layouts.js`, `ui/stack.js` | click test through the `--script` snapshot hook |
| 5 | Numbers | one fill, meaning-only colour, buttons | `ui/layouts.js` `ltFyx` | snapshot, click test |
| 6 | Header and dock | state pill, quieter Talk, states | `ui/layouts.js`, `ui/app.css` | snapshot of each Talk state |

States to draw and check (each gets a picture in the test record): no mail, one important mail, an urgent mail, no pending tasks, overdue task, task completed, listening, thinking, speaking, VS Code connected and not, widget collapsed, widget expanded.

Motion budget: entrance 240 ms ease-out; card turn 320 ms; checkbox fill 180 ms; nothing loops while idle; reduced-motion removes all of it. Idle CPU and RAM must not rise: the last figures on record are from 1.0.11 (27.6 ms/s, 407 MB private), so the first step is to re-measure today's build and use that as the line.

Responsive: the stack already resizes for S, M and L; every rule above has a one-line fallback (pager hides first, then the sentence, then the sub-line) so a word is never cut.

---

## H. Verdict

- **Stays:** the six parts and their order; Apple glass with real wallpaper blur; round shapes; Talk in the middle; honest numbers; the red edge on the mail that matters; no sounds.
- **Must change:** the hierarchy (one loudest thing), the greeting row, the vertical page dots, the five pill styles, the four-colour numbers, cut and clipped words in Bento.
- **Removed:** the permanent red "Urgent mail" pill; the clock inside the greeting card; the white Done pill; the "x" far from its mail; the unexplained green dot.
- **Added:** a state-aware status pill; "1 of 3" with arrows and a peek of the next; a ring checkbox with a completed state; clickable numbers; sender and date on the mail; a contrast floor and a five-wallpaper test.
- **Best direction:** Glass Companion, with the greeting's one-time state shift.

### What I need from you
Say **yes to Direction 1**, or tell me which of the three you want. Nothing is built until you do. If you say yes, I will start with step 1 (tokens) and show you the pictures on the five wallpapers before touching a card.
