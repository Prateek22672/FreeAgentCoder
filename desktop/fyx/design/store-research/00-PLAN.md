# Fyx and the Microsoft Store: what the research says, and the plan (6 Dec 2026)

Nothing has been published, registered or submitted. This is research and a plan for you to decide on.
The raw evidence is in this folder: `01-demand-traction.md`, `02-store-mechanics.md`, `03-store-competitors.md` and `store-search-271-apps.csv` (271 Store apps, real rating counts from the Store's own data, US and India).

---

## 1. The honest answer first: what kind of "agentic" is Fyx, and is it another project for the folder?

**Today, Fyx is a very polished desktop surface with a thin brain.** What it does on its own:
- It reads Gmail and turns it into to-dos, "get ready" packs and drafted replies.
- It follows FreeAgentCoder's coding agent: progress, OK requests, done.
- It keeps to-dos and a focus timer, and talks.
- Since today it also keeps notes for you and notes about you, and shows what it did in "Fyx today".

**Mail alone is not a moat.** Google turned Gmail AI summaries on for everyone for free. Copilot is free on every Windows PC. Superhuman, Shortwave and Motion are funded companies doing the inbox-and-day brain. ChatGPT's daily brief (Pulse) was retired. If Fyx's pitch is "an AI that reads your mail", it loses to free tools people already have.

**What nobody on the Store does yet:** no app combines to-dos, mail deadlines, *coding-agent progress* and a voice/ask box on the desktop.
- The closest is Smart Notch's paid "Notchy" (it follows Codex, Claude Code, Cursor and Antigravity from the notch). That is the one to watch.
- On the Mac, the same idea sells: Vibe Island, where one user wrote "one of the best $15 I have ever spent".
- On Windows it is just starting (Fly Island 720 GitHub stars, Openbar 57, TwoCode €9.99).

**Is it a "useless project"?** Not if it stops being sold as an island or a mail reader, and is sold as **the desktop companion for people who build with AI agents, and their day around it**. That is narrow, but:
- it is less crowded;
- it is proven on Mac;
- it matches the audience you already have: FreeAgentCoder, about 25 installs a day.

It *would* become a folder project if:
- it launches as island number 31 into the Store with no ratings, no traffic of its own and no number telling us whether people come back; or
- most people never connect mail, so most of the value never shows.

**What we don't know yet, and must know before spending more:** how many people use Fyx at all, how many connect mail, and how many come back the next day and the next week. Nothing in this research can answer that. Only our own numbers can, from the admin's Fyx report (built, not deployed).

## 2. Your five questions, answered with numbers

### How many people search for it?
**Not public.** The Store gives no search volume to anyone, and Google Trends says "not enough data" for "dynamic island for windows" (US, 12 months). The proxies we do have:
- YouTube: one "Dynamic Island on Windows" Short has 459K views, and a 212K-subscriber creator's video has 37.6K.
- Windows Central covered Notchify twice (Aug and Sep 2026).
- GitHub: 779 "notch windows" repositories. DynamicWin has had about 97K downloads in 16 months.
- The interest is real. It is mostly curiosity about the *look*.

### How many downloaded?
**The Store does not publish installs.** It publishes rating counts. Using the usual rule of 30–100 installs per rating (an estimate):

| Segment / app | Ratings (global) | Installs (estimate) |
|---|---|---|
| All 14 island/notch apps together | ~1,010 | ~30K–100K |
| NotchPixel ($9.99, best paid island) | 560 | ~17K–56K |
| Smart Notch (free + Pro, follows AI agents) | 193 | ~6K–19K |
| Seelen UI (desktop shell) | 5,711 | ~170K–570K |
| Widget Launcher (widgets) | 17,773 | ~0.5M–1.8M |
| Focus To-Do (Pomodoro) | 70,826 | ~2M–7M |

- India's counts are about 5–20% of the US for the same app.
- Indie reality, self-reported:
  - a free utility with no marketing: 169 installs in 90 days;
  - a paid app with an empty keyword field: 8 page views in 30 days;
  - a menu-bar app (Glassline): 30–40 users in about 3 weeks.

### How many charge, and what?
- Of the 188 relevant apps: **36% free, 55% free with in-app purchases, 9% paid.**
- Island apps that charge: $0.99, $1.49 and $9.99 one-time. Only NotchPixel has traction among them.
- Reviewers complain about paywalls and "too expensive" even at $9.99.
- One island maker reports "20k+ users" and "$500+ total revenue". The Store is distribution, not income.

### How many are lower quality than us?
Honestly:
- **Most island apps are weak:**
  - 11 of the 14 have under 100 ratings.
  - India alone lists at least 7 clones with zero ratings.
  - The #1 result for "dynamic island" is a paid app with 0 ratings.
  - Real complaints about rivals: "constant ~56% of one CPU core while idle" (Notchify), "laggy and stuttery", "250MB+" RAM, the island blocking what is under it, unsigned installers, hotkeys that hijack games.
- **Two are good and moving fast:** NotchPixel (4.9★, ~21 text reviews a month) and Smart Notch (4.6★, has AI-agent tracking). We cannot claim "better" until we compare them side by side on the same PC, measured.
- **Where Fyx is measurably ahead today:**
  - Idle use is about 35 ms of CPU per second, under half a percent of this laptop's processor and far below the 56% complaint.
  - Nothing floats over your apps.
  - It is signed through the Store if it ships there.
  - The agent, the mail moments, the notes and the day ring are in one place.
  - RAM is **not measured yet**, and it is the next thing to check.

### How do we get traction?
What worked for comparable tools, in order of how often it mattered:
1. A Store listing, for trust and signing.
2. A Reddit showcase post (r/windowsapps, r/desktops, r/windowscustomization, and for us r/vscode and agent communities).
3. **One** creator video.
4. Tech press: Windows Central covers notch apps.

A GitHub repo alone rarely did it. The Store itself sends almost no one to an app with zero ratings: "distribution, not discovery".

**Three-month install range (estimate, low confidence):**
- worst: 100–500;
- typical, with one decent Reddit or YouTube moment: 1,000–4,000;
- best, with a creator breakout: 15,000–50,000.

## 3. Where to stand

- **Be found as:** a notch / desktop widgets app.
  - "notch", "dynamic notch" and "desktop widgets" have weak competition: the US top-10 for "notch" has a median of 76 ratings, and India's has a median of 0.
  - **"Dynamic Island" is an Apple trademark**, so keep it out of the title, keywords and screenshots, and keep Apple and Google logos out of the icon choices.
- **Be kept as:** the companion for people who build with AI agents, plus their day (the agent's progress and OKs, to-dos, focus, mail moments, notes).
- **Don't compete on:** "to do" (Microsoft To Do, 113K US ratings), "mail" (Outlook, 159K), or US "AI assistant" (Copilot, 200K).
- **Title idea:** "Fyx: Desktop Notch & Widgets". The Store's rule 10.1.1 forbids marketing text and extra keywords in the title, so keep it plain.
- **7 keywords:** notch, dynamic notch, desktop widgets, productivity widget, desktop assistant, ai companion, coding agent.

## 4. What must be true before we submit (gates)

| # | Gate | Why | Status |
|---|---|---|---|
| G1 | Useful with **no Gmail connected** | Reviewers can't use your Gmail, and most people won't connect it. | Partly. Agent, to-dos, focus, notes, greeting and day ring work without mail; the first-run screens need a check. |
| G2 | Light: idle CPU under 1% of total, RAM measured | The #1 complaint about every rival | CPU yes (~35 ms/s). **RAM not measured.** |
| G3 | Privacy that matches reality | Policies 10.5.1–10.5.5: opt-in before mail or screen goes to a cloud model, a privacy URL that lists the real flows. Google's restricted-scope security assessment applies if mail passes through our Cloudflare worker. | /privacy was corrected 5 Dec; the worker path needs checking against Google's rule. |
| G4 | **Account type** decided | Policy 10.14: a publisher name that reads as a business ("Codeloft"), or an app that needs API keys for its main job, may require a company account. An individual account can't be converted later. | Your decision. |
| G5 | A Store build that passes | Self-updater off (10.2.2); startup task off until you ask in onboarding (10.2.8); generative AI ticked and the in-app Report path working (11.16, the top rejection reason for Electron AI apps); demo mode for the reviewer (10.3); a real icon and tiles. | Store package built 5 Dec; self-updater and startup default need checking; demo mode exists for snapshots and needs to be reachable in the Store build. |
| G6 | We can measure it | Campaign IDs on every link; Fyx users, mail connections and day-1/day-7 return in the admin | The admin's Fyx report is built but not deployed (your deploy). |

## 5. The plan (nothing here runs without your go)

1. **Decide G4** (individual or company), because it can't be changed later.
2. **Close G1, G2 and G5** in the app. G2 is mostly measuring RAM. G5 is a few days.
3. **Register** at storedeveloper.microsoft.com (free; ID and selfie; review takes 2–5 business days) and reserve "Fyx" (held 3 months).
4. **Soft launch as "Direct link only"** (not discoverable). Send it to FreeAgentCoder users and testers with campaign IDs. Goal: the first 20–50 honest ratings, and a real number for "do people come back on day 7?". Ask for a rating only after a few days of use, at most once every 3 months, and never in exchange for anything.
5. **Go discoverable** in the US and India with the keywords above, 4+ captioned screenshots, poster art (720×1080) and hero art (1920×1080). Then one Reddit showcase, one creator video and a short to Windows Central.
6. **Money:** free. The Store pays little at launch, and paywalls draw anger in this niche. A later Pro should be tied to what costs us money (the AI) and fit the spending rule (free tiers until about 1,500 installs).

## 6. What would make the effort pay off: product, not marketing

Mail alone won't carry Fyx. In order of value for the audience we have:
1. **Follow more than FreeAgentCoder:** Claude Code, Codex CLI, Cursor and others, as their own status files and logs allow. This is the one feature with proven pull on Mac and only Smart Notch Pro on Windows.
2. **Calendar** (Google or Outlook). The moments engine exists, and a calendar makes "before, start, after" work without mail.
3. **Notes that act:** "remember that I prefer short replies" → used when Fyx drafts. The notes store was built today, and the Ask command is not built yet.
4. **The day ring and "Fyx today"** shipped in 1.0.11, so people can see the value daily.

## 7. Confidence and what was not verified

- Rating counts come from the Store's own data (6 Dec), so they are solid. Installs are estimates (30–100× ratings).
- Search volume, installs and the Top-free ranking formula are not public. We did not load a live listing page in a browser.
- Reddit, Product Hunt and Google Trends were mostly blocked, so the hook ranking is about 55% confidence.
- India-specific Partner Center delays or fees were not seen. The docs say none.
