# Microsoft Store competitor landscape (fetched 6 Dec 2026)

Raw findings from the research helper. Full data: `store-search-271-apps.csv` (this folder).

## Method
- Store search API `storeedgefd.dsx.mp.microsoft.com/v9.0/search` (market US and IN, Windows.Desktop), 25 queries × 2 markets, top 10 each → 271 distinct products.
- Exact per-market RatingCount / AverageRating / price / last update from `/v9.0/products/{id}` (search cards are rounded and sometimes stale: ChatGPT Classic card "1K" = 2,942 real).
- All-time global RatingCount from `displaycatalog.mp.microsoft.com/v7.0/products?bigIds=…` (227 of 271; Win32 "XP…" apps and Copilot not public).
- Reviews from `apps.microsoft.com/api/products/getReviews/{id}?orderBy=MostRecent`.
- Counts differ by market: Widget Launcher 5,270 US, 720 IN, 17,773 global.
- **Not public:** installs/downloads, in-app prices, search volume per term. "Installs ≈ 30–100× ratings" is a rule of thumb (estimate).

Query codes: DW desktop widgets, W widgets, DI dynamic island, MB menu bar, MAC macos, CC control center, AIA ai assistant, PA personal assistant, DA desktop assistant, VA voice assistant, AIC ai companion, DP daily planner, TD to do, FT focus timer, PO pomodoro, N notes, AIN ai notes, EA email assistant, M mail, TB taskbar, L launcher, PW productivity widget, DC desktop customization, CA coding assistant, VS vs code. Suffix -u = US only, -i = India only.

## The 45 most relevant (sorted by global ratings)
| # | App | Publisher | Price (US / IN) | Avg US/IN | Ratings US | Ratings IN | Global | Updated | Queries | What it does |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Microsoft To Do | Microsoft | free | 4.7/4.7 | 113,484 | 20,104 | 619,937 | 2026-12 | TD | task lists, reminders |
| 2 | Outlook for Windows | Microsoft | free+IAP | 4.8/4.8 | 158,594 | 10,937 | 602,312 | 2026-08 | AIA-u,AIC-u,CA-u,DA-u,M-u,PA-u | mail and calendar |
| 3 | Mail (eyacker.com) | eyacker.com | free | 4.5/4.4 | 18,030 | 5,837 | 272,847 | 2026-08 | M,EA-u | multi-account email |
| 4 | Microsoft Copilot | Microsoft | free | 4.6/4.7 | 200,355 | 59,966 | n/p | 2026-03 | AIA-u,AIC-u,AIN-u,CA-u,CC-u,PA-u,VA-u | Microsoft AI assistant |
| 5 | One Calendar | Code Spark | free+IAP | 4.4/4.5 | 18,835 | 431 | 98,547 | 2026-11 | DP-u | calendar aggregator |
| 6 | Assistant DataBot | RoboBot Studio | free+IAP | 4.5/4.2 | 2,280 | 189 | 73,504 | 2026-04 | AIA,VA,PA-u | AI chatbot as "personal assistant" |
| 7 | Focus To-Do | Super Element | free+IAP | 4.7/4.5 | 8,880 | 3,262 | 70,826 | 2026-08 | FT,PO,TD | Pomodoro + tasks |
| 8 | TranslucentTB | C. Milette | free | 4.6/4.5 | 7,790 | 1,587 | 60,557 | 2026-11 | DC,TB,DA-u,MB-u | transparent taskbar |
| 9 | Bree AI | Bree AI Tech | free+IAP | 4.6/4.5 | 5,608 | 975 | 25,188 | 2026-03 | AIA-u,PA-u | AI chatbot |
| 10 | PowerPom | Productive Team | free | 4.7/4.6 | 3,023 | 1,095 | 19,795 | 2026-05 | PO,FT-u | Pomodoro timer |
| 11 | Widget Launcher | Chan Software | free+IAP | 4.5/4.6 | 5,270 | 720 | 17,773 | 2026-06 | DA,DW,L-i,W,DC-u,PW-u | gadgets (clock, weather, RSS) |
| 12 | Taskbar+ | PeroSoftware | free+IAP | 4.6/4.2 | 2,782 | 606 | 16,276 | 2026-06 | MB,TB,DC-u,MAC-u | taskbar/dock customiser |
| 13 | ChatGPT Classic | OpenAI | free+IAP | 4.1/4.2 | 2,942 | 1,835 | 16,215 | 2026-11 | AIA,AIC-u,AIN-u,CA-u,DA-u,PA-u,VA-u | chat app |
| 14 | BeWidgets | BeXCool | free+IAP | 4.4/4.5 | 1,829 | 424 | 11,587 | 2026-11 | DW,PW,W,DA-u,DC-u | clock, weather, photo, stock widgets |
| 15 | Visual Studio Code | Microsoft | free | 3.1/4.7 | 10,623 | 2,384 | n/p | 2021-08 | VS,CA-u | code editor |
| 16 | Widgets - Desktop Gadgets | Retro Gameplay | free | 4.2/4.2 | 1,969 | 620 | 10,053 | 2026-09 | DW-i,PW,W | widget collection |
| 17 | Desktop digital clock | Wuhan Net Power | free+IAP | 4.6/4.4 | 1,354 | 534 | 9,683 | 2026-11 | DA-i,DC-i,DW-i | clock widget |
| 18 | ChatGPT | OpenAI | free+IAP | 4.1/4.4 | 929 | 491 | 6,831 | 2026-12 | AIA-u,…,VS-u | desktop app (Work, Codex) |
| 19 | Zoho Notebook | Zoho | free+IAP | 4.6/4.5 | 2,140 | 422 | 6,531 | 2026-11 | N | notes/tasks, AI transcription |
| 20 | Seelen UI | Seelen | free | 4.5/4.2 | 707 | 317 | 5,711 | 2026-12 | MB,DC-u,TB-u,W-u | desktop shell: toolbar, dock, widgets, launcher |
| 21 | Smart Widgets | Smart Utilities | free+IAP | 4.5/4.5 | 1,008 | 216 | 3,939 | 2026-12 | DW,W,DC-u,FT-u,PW-u | clock, weather, crypto, countdown |
| 22 | Spark Desktop | Spark Mail | free | 4.7/4.6 | 1,172 | 49 | n/p | 2025-09 | EA-u | email client |
| 23 | Desktop Pets | Qubit Tech | free+IAP | 4.5/4.5 | 181 | 35 | 799 | 2026-06 | DA-i | animated pets |
| 24 | Claude | Anthropic | free+IAP | 4.6/4.7 | 106 | 55 | 696 | 2026-12 | AIA-u,AIC-u,CA-u,PA-u | chat app |
| 25 | Super Productivity | johannesjo | free | 4.9/4.9 | 108 | 34 | 654 | 2026-12 | PO-u,PW-u | open-source to-do + timer |
| 26 | FluentFlyout | unchihugo | free+IAP | 4.2/4.9 | 83 | 19 | 638 | 2026-12 | DW-u,DI-u,TB-u | open-source media flyout |
| 27 | NotchPixel | Kore Industries | $9.99 / ₹299 | 4.9/4.7 | 75 | 87 | 560 | 2026-12 | DI-i | island notch, 7-day trial |
| 28 | Raycast | Raycast | free+IAP | 4.6/5.0 | 83 | 25 | 426 | 2026-12 | L-u | command bar: launcher, AI, notes, focus |
| 29 | Cute virtual assistant | Carrot App | free+IAP | 4.2/0.0 | 112 | 0 | 306 | 2026-04 | PA-i | cartoon assistant |
| 30 | Notion | Notion Labs | free | 4.1/4.6 | 239 | 120 | n/p | 2025-03 | AIN,AIA-u,… | notes with AI |
| 31 | Smart Notch | Dev_avinash | free+IAP | 4.6/4.8 | 33 | 40 | 193 | 2026-12 | PW-i,DI-u | island: music, stats, focus timer, clipboard, AI-agent tracking (Pro) |
| 32 | AonW | Aditya T. | free | 3.1/3.5 | 14 | 11 | 114 | 2026-04 | DA-i,PA-i | student assistant |
| 33 | Dynamic Edge | E. Engida | free+IAP | 4.5/4.8 | 12 | 8 | 100 | 2026-12 | DI | island / edge dock, media |
| 34 | Todoist | Doist | free | 4.3/4.3 | 27 | 6 | 87 | 2026-11 | TD,DP-u,PW-u | tasks |
| 35 | Notchify | Kingpindev | $9.99 / ₹299 | 0/0 | 0 | 0 | 45 | 2026-12 | DI-i | notch: music, notifications |
| 36 | Jarvis Assistant | Chris Engineer | free+IAP | 3.1/0.0 | 7 | 0 | 42 | 2026-09 | PA-i,VA | voice assistant |
| 37 | Dynamic Ledge | S. Shandilya | free+IAP | 4.8/4.5 | 6 | 14 | 35 | 2026-12 | PW-i | island: music, timer, clipboard |
| 38 | GitHub Copilot | GitHub | free | 4.6/4.5 | 27 | 26 | n/p | 2026-12 | VS-u | AI coding agents |
| 39 | Win Dynamic Island | Nactro | $0.99 / ₹74 | 0/0 | 0 | 0 | 26 | 2026-07 | DI-i | island clone |
| 40 | NotchX | Navneet Kaur | free | 0/0 | 0 | 0 | 11 | 2026-10 | PW-i | notch clone |
| 41 | Top Island | corzyyy | free+IAP | 0/0 | 0 | 0 | 9 | 2026-12 | DI-i | island clone |
| 42 | Dynamic Island for Windows | BEEBHNY | $1.49 / ₹109 | 0/0 | 0 | 0 | 2 | 2026-07 | DI | island clone |
| 43 | WinIsland | Deep Skylabs | free | 0/0 | 0 | 0 | 2 | 2026-08 | DI | island: music, clipboard |
| 44 | Dynamic Dock | R. Choque | free+IAP | 0/0 | 0 | 0 | 2 | 2026-11 | DI-i | dock/island |
| 45 | Isle Notch | G. Aytekin | free+IAP | 0/0 | 0 | 0 | 1 | 2026-10 | DI-i | minimal island |

## Counts and shares
83 of 271 judged unrelated (games, browsers, OEM tools) → 188 relevant.

| | All 271 | Relevant 188 |
|---|---|---|
| Free | 132 (49%) | 68 (36%) |
| Free + in-app purchase | 121 (45%) | 103 (55%) |
| Paid | 18 (7%) | 17 (9%) |
| Median rating count | 498 | 370 |
| < 50 ratings | 72 (27%), 10 with zero | 52 (28%) |
| < 100 ratings | 96 (35%) | 70 (37%) |
| ≥ 10K ratings | 44 | 27 |
| Average under 3.5 (rated) | 40 of 261 (15%) | 26 of 184 (14%) |

- Top: Xbox 2.51M, Microsoft To Do 620K, Outlook 602K; Copilot 200K US / 60K IN.
- India counts ≈ 5–20% of US counts. Median average rating 4.3.
- Paid island apps: $0.99, $1.49, $9.99 one-time. Best-rated paid apps: Mail+ ($4.99, 4,649), TaskbarX ($1.99, 1,652), NotchPixel ($9.99, 560).
- Segments (global ratings): island/notch 14 apps ≈ 1,010 ratings in all (top 560, 11 of 14 under 100); widgets 19 apps, three ≥ 10K; taskbar TranslucentTB 60.6K; focus/Pomodoro Focus To-Do 70.8K, PowerPom 19.8K.
- Install estimates (30–100× ratings, estimate): whole island niche ≈ 30K–100K; NotchPixel 17K–56K; Smart Notch 6K–19K; Seelen UI 170K–570K; Widget Launcher 0.5M–1.8M.

## Six closest competitors: latest 10 reviews
1. **Seelen UI** (free): "Beautiful and minimal!", found via TikTok; complaints: can't delete, toolbar pop-up bug, one wallpaper forced on all monitors.
2. **Smart Notch** (free + one-time Pro): "best and non laggy notch", "they actually listen"; complaints: auto-hide still blocks the area, "more options for the unsubscribed", can't hide from the taskbar, Bluetooth volume bug.
3. **NotchPixel** ($9.99, 7-day trial): "Smooth, very reliable", "well worth the money"; complaints: "too expensive", "after the trial let them keep the notch" with fewer features, conflict with NVIDIA's recorder.
4. **Widget Launcher**: "mostly all of the good stuff is free"; complaints: few widgets, weather broken, "NEVER OPENS RIGHT".
5. **Smart Widgets**: "love this app"; complaints: "Keeps crashing", confusing editing, paywall surprise.
6. **Raycast**: "Feels like Mac"; complaints: extension errors, heavy RAM on 8 GB, hotkey on Windows 10.
- Also: BeWidgets "too hard to use" after a redesign, paywall anger; Dynamic Edge "bought pro but didn't get it".
- Review pace (text reviews per 30 days, estimate): Smart Widgets ~23, BeWidgets ~25, NotchPixel ~21, Seelen UI ~15, Smart Notch IN ~19; Widget Launcher ~7.5, Raycast ~1.6.
- **Overlap:** Smart Notch Pro "Notchy" follows AI coding agents (Codex, Claude Code, Cursor, Antigravity) from the notch, plus focus timer, tasks, notifications. No app found combining to-dos, mail deadlines, agent progress and a voice/ask box.

## Honest read
- **Crowded, don't target:** "to do" (To Do 113K US), "mail"/"email assistant" (Outlook 159K), US "ai assistant"/"personal assistant"/"ai companion"/"voice assistant"/"coding assistant" (Copilot 200K; US top-10 median 1.4K–2.6K), "launcher" (game launchers), US "notes"/"daily planner"/"pomodoro", "taskbar".
- **Moderate (a few hundred ratings in India, ~1–5K in the US):** "desktop widgets", "widgets", "desktop customization" (US top three 5.3K / 1.8K / 1.0K; India top 720, "widgets" top-10 median 21).
- **Empty or weak:**
  - "dynamic island", "notch", "dynamic notch": US top-10 median 76 ratings; #1 for "dynamic island" is a paid app with 0; India median 0; best real app 75–87. Open but closing: India already lists ≥ 7 zero-rating notch clones; NotchPixel and Smart Notch gain reviews fast.
  - "macos", "menu bar", "control center": no real macOS-style app; OEM tools lead (no search-volume data, may be rarely typed).
  - India: "personal assistant", "ai companion", "desktop assistant", "voice assistant", "ai notes", "coding assistant", "productivity widget": top-10 medians 5, 12, 26, 19, 10, 52, 7; nothing above ~1.8K.
  - "desktop companion" (Desktop Pets 181), "sidekick" (0), "ai widget" (0), "claude code" (0).
- **Terms we could rank for:** both markets "dynamic island", "notch"/"dynamic notch"; India "productivity widget", "desktop assistant", "personal assistant", "ai companion", "desktop widgets", "widgets"; US "desktop companion", "ai widget".
- "Fyx" has no search value (returns unrelated apps). Exact-title matches seem to rank first even with 0 ratings (inference, untested), so title and subtitle should carry the searched words. NB: "Dynamic Island" is an Apple trademark (see 02-store-mechanics.md), so it can't be in the title; "notch" and "desktop widgets" can.
- Pricing: free is normal; notch apps charge $0.99–9.99 one-time and still get "too expensive" and paywall complaints.
