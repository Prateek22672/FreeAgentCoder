# Demand and traction: Windows island / desktop companion apps (research 6 Dec 2026)

Raw findings from the research helper (tinyfish search/fetch + GitHub API). "EST" = estimate.

**Bottom line:** demand is real and visible, and it is the most crowded corner of Windows customisation right now. A free solo app with no breakout channel lands in the hundreds to low thousands of installs in 3 months.

## 1. Demand evidence
GitHub (API, 6 Dec 2026; download counts include auto-update traffic, e.g. TranslucentTB says its 58.3M downloads are mostly App Installer update checks):

| Project | Stars | Release downloads |
|---|---|---|
| DynamicWin (FlorianButz) | 670 | 96,870 (79,422 on v2.0.3, Oct 2025) |
| Seelen UI | 18,830 | 4.19M |
| YASB | 5,903 | 545k |
| Lively | 20,346 | 22.6M |
| TranslucentTB | 21,096 | — |
| PowerToys | 141,846 | — |
| Flow Launcher | 16,193 | — |
| Rainmeter | 6,205 | — |
| **Daozai** (Renly1994/xiaotang-daozai): free Rust "Windows desktop companion": mail codes, schedule, to-dos, AI quota, lyrics. Closest to Fyx | 2,445 (+370 forks) in 33 days | ~109,530 |
| V-Notch | 136 | 51,746 |
| exuupery/island | 210 | 295,162 in ~2 months (likely updater-inflated) |

- Crowding: GitHub "notch windows" = 779 repos. NotchPixel's own guide lists 13 apps (10 free), "over 30" in its full comparison. A Reddit reply to a new island app: "YET ANOTHER ONE".
- Menu bar / Control Centre: Glassline ($9.99, Store) and TopBar launched Sep–Oct 2026; Glassline's developer, 21 Oct: "around 30-40 users right now".
- YouTube: a Short with 459,115 views (18 Jul 2026, youtube.com/shorts/MFr2cmCBrXg); Tanjim The Tech Guy (212K subs) 37,639 views; NotchPixel's own video 5,060.
- Product Hunt: Cosmic-light (free island + Gemini chat) 83 upvotes, #19; Notchzy 61, #36; Quiera, Dynamic Edge, Repri, Isle Notch, fly-island launched Oct–Nov (counts blocked).
- Reddit: an r/desktops island post 49 upvotes / 17 comments; Oriel (free island) 0 comments after 19 days; Openbar ("Dynamic Island for your AI coding agents") no visible reaction.
- Press: Windows Central covered Notchify twice (10 Aug, 7 Sep 2026).
- Google Trends, US 12 months, "dynamic island for windows": "doesn't have enough data".
- "AI companion" alone pulls weakly: Cosmic-light has AI chat in its island and 20 stars.

## 2. How comparable tools got users
1. Lively: word of mouth only ("I don't do any marketing"); ~6 years to 20k stars.
2. TranslucentTB: Store + word of mouth; README claims 10M users.
3. Seelen UI: Reddit (Aug 2024) → Store → XDA; 4M+ downloads, 20k+ concurrent users, 13.6k stars by Nov 2025 (~2 years).
4. DynamicWin: r/csharp showcase (Aug 2024) → YouTube tutorials → 96.9k downloads in 16 months.
5. Fly Island (China): one Bilibili video (8,336 views) → 720 stars, ~12k downloads in 4 months.
6. Smart Notch: Store + Reddit; claims "20k+ users" but "total app revenue of 500+ dollars".
7. Files, YASB: repeated press (Windows Central, MakeUseOf).
8. Glassline: Store + Reddit → 30–40 users in ~3 weeks.

What mattered: a Store listing, Reddit showcase posts, one creator video, tech press. A GitHub repo alone rarely did.

## 3. What people complain about (our chance to be different)
- CPU: "constant ~56% of one CPU core while idle and hidden"; "animations are laggy and stuttery" (Notchify thread).
- A hard-coded Ctrl+Shift+S hook "hijacks fullscreen games" (Notchify).
- RAM: Smart Notch "250MB+"; DynamicWin issue #92 "High RAM usage, battery usage, laggy".
- Overlap: the island blocks what is under it (Windows Central).
- Taskbar replacements "crash the OS or eat lots of CPU"; abandonment (MyDockFinder slow for two years; Rewind shut down 19 Dec 2025 after Meta bought Limitless).
- Paywall without a trial: "not worth it". Unsigned installers ("isn't code-signed yet").
- Windows widgets hated for "feed content, motion, notification badges, accidental activation"; Copilot/Recall for boot time and memory.
- Mail privacy: "never been asked by Google to grant their crappy AI permission to read my emails".

## 4. Big players (US prices)
| Product | Price | What it does |
|---|---|---|
| Microsoft Copilot | free app; M365 Premium $19.99/mo; Pro $99.99/mo | chat on Windows, Copilot in Outlook/Office |
| Google Gemini | free; Plus $4.99; Pro $19.99; Ultra $99.99/$199.99 | Gmail/Calendar/Docs assistant; Gmail AI summaries on for everyone |
| Apple Intelligence | free on Apple devices | mail and notification summaries, Siri with personal context |
| Notion | AI in Business $20/seat/mo yearly | agent, meeting notes, search |
| Superhuman | $30/mo ($25 yearly), no free plan | AI email client |
| Shortwave | free; $18–120/seat | AI email client |
| Motion | $19–29/seat/mo | AI calendar and tasks |
| Reclaim | free; Starter $10/seat | auto-scheduling |
| Sunsama | $22/mo ($17 yearly), no free plan | daily planner |
| Granola | $0 / $14 / $35 | meeting notes |
| Rewind / Limitless | shut down 19 Dec 2025 | screen and audio memory |

ChatGPT Pulse (daily brief from Gmail + Calendar, Pro-only) was retired mid-2026. None of these is a free Windows desktop island + widget; the inbox-and-day "brain" itself is covered by big players or funded startups.

## 5. Honest read: installs in 3 months (EST)
- Worst 100–500 (Glassline pattern; Cosmic-light launch).
- Typical 1,000–4,000 with one decent Reddit or YouTube moment (DynamicWin ~6k/month, V-Notch ~5k/month).
- Best 15,000–50,000 with a creator/Reddit breakout (Daozai ~100k downloads in 33 days via Chinese video channels; Smart Notch 20k+ claimed).
- Own audience floor: FreeAgentCoder ~25 installs/day ≈ 2,250 in 90 days; if 5–15% try a desktop app ≈ 110–340.
- Hook that gets found: "Dynamic Island for Windows" (most search/video pull; least defensible, 13–30+ mostly free rivals; and "Dynamic Island" is an Apple trademark, so not in the Store listing).
- Hook that keeps people: "desktop companion for people who code with AI agents" (proven on Mac: Vibe Island "one of the best $15 I have ever spent"; on Windows only Fly Island, TwoCode €9.99, Quiera, Openbar 57 stars). Narrower, less crowded, matches the VS Code audience.
- Recommendation from the research: be found as an island for Windows, be kept for agents + your day (mail, to-dos, focus).
- Confidence medium-low (hook ranking ~55%; install numbers low: updater-inflated downloads and self-reports; Reddit, Product Hunt, Trends mostly blocked).
- Watch: idle ~1% CPU and < 150 MB RAM; signed installer or the Store.
