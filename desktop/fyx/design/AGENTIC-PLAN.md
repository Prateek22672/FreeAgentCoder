# Fyx: the agentic plan (12 Dec 2026)

## Why install Fyx (the one answer)

**Fyx is an assistant that lives on your desktop, learns how you work, and does the routine parts for you, always asking before anything that matters.**

Other tools answer when you ask. Fyx notices: the exam on Monday, the mail that needs a reply, the three apps you open every morning. It offers one useful thing at the right moment, does it when you say yes, and shows you exactly what it did.

What Fyx is not: an ad blocker, an autofiller or a chatbot. Skipping ads and filling forms are two of its skills, not the product. If a feature doesn't make Fyx a better assistant that notices, plans and does the work, it isn't the headline.

Three proofs a new person sees in the first week:
1. **It knows your day:** exams, fees and interviews from mail and to-dos, ranked on the widget by time and importance, with no AI and no tokens.
2. **It learns your routines:** after three days of doing the same things together, it offers one shortcut ("Start work: VS Code · Chrome · Spotify"), then offers it near that time each day.
3. **It does the work with you watching:** a plan card shows each step, what is left for you, and Do it / Not now. Nothing happens before you press.

## What is built (1.0.21)

| Piece | Where | Notes |
|---|---|---|
| Routine learning and shortcuts | `lib/routines.js`, widget card "Fyx noticed" / "Your routine", dashboard Work page "Routines and shortcuts" | Learns only from what Fyx did with its own rules, and only safe kinds (open app/site/folder/project, timer, music). It holds 4 weeks on this PC. Offer: one at a time. "No" rests it 30 days, "Never" is forever. Say the name or press Run. Switch, Remove, Forget. |
| Plan card | `ui/app.js` answerBlock | Each step on a row, what is yours marked "You", "Nothing happens until you press Do it". |
| Form pill | `lib/work/forms/watch.js`, `lib/formchip.js` | Silent unless it can fill or has just saved something. When it saves, it names the details (never the values) and offers See (My details). Sits bottom-left, off the Submit button. |
| Writing help | `lib/tidy.js` (no AI), `lib/askai.js`, mail draft card | Fix spelling runs on this PC and never touches links, numbers or emails. Polish (model) is used only if every number, link and address survives. Ask ChatGPT / Ask Claude opens with the prompt filled in and copied. |
| Connect Gmail guide | widget card "Connect Gmail", mail connect card | 3 steps. The App Password you copy is picked up when you come back, and cleared from the clipboard once it is stored. "Not now" rests it for the week. |
| What to call you | `lib/callme.js`, setup + Customize | Name, Boss, Sir, Ma'am, Chief, Captain, Dude, Bro, Buddy, Dear, Agent, or your own word. Used in every greeting. |
| Up next ranking | `lib/tileOrder.js` rankNext | Time first (overdue, within 3 h, today, tomorrow…), then kind (exam, payment, interview…), then your flag. Rules only. |

## Added in 1.0.22 (12 Dec 2026)

| Piece | Where | Notes |
|---|---|---|
| Agent tasks: the job hunt | `lib/missions/jobs.js`, `lib/missions/index.js`, `lib/missions/agentPage.js` | Questions first (roles, places, remote, level, skills, how many, send mode, resume, missing details), then "Here's what I'll do", then Start. Jobs come from 48 company job boards with India jobs (Greenhouse, Lever, Ashby public JSON, probed 12 Dec), never from LinkedIn and the like. Each application opens in Fyx's own window (`persist:fyx-agent`, no downloads, no permissions) and is filled from the vault only. Fyx never answers legal ticks, AI-policy, voluntary equal-opportunity questions or "why us" essays (`ONLY_YOU`). It stops and brings the window forward for a sign-in, an "are you human" check, an emailed code, or a required question left empty, which it outlines on the page. Sends only after "Send it" (or on its own, if the person chose that, one every 20–45 s). Counted as applied only when the employer's thank-you page shows; otherwise it asks. Max 2 a company, never twice the same job. No model reads a job post, so hidden "mention the word X" traps have nothing to talk to. |
| Sites that ban bots | `ASSIST` in `lib/missions/jobs.js` | LinkedIn, Naukri, Indeed and Internshala (their terms name bots and AI agents): Fyx only opens their search in the person's own browser. |
| Agent monitor | `lib/missions/monitor.js` | A card in the bottom-right corner over every app: the counts (found, applied, skipped, not sent), the current step, the one press it needs, and Pause, Stop and Open in Fyx. It cannot take the keyboard and runs no script. It folds to a pill, and a question always unfolds it. |
| Agents page | `ui/dashboard.js` (Agents) | The intake, the live task with the same buttons, every job with its state, the log, and earlier tasks with Carry on, Details and Remove. "+ New task" on Work goes here. A waiting task is first in "Needs you" on the home page. The widget header shows "Applying 3/10" or "Agent needs you". |
| Writing dot | `lib/chatdot.js`, main.js dot block | Replaces "Write a WhatsApp message". In a chat app's message box: Fix spelling (on this PC), Rewrite, Shorter, More polite, ChatGPT, Claude. Replace puts the new words in the box (Ctrl+A, Ctrl+V) with Undo. It never presses Enter or Send. |
| Find a setting | Help page | Words people use, mapped to the page and the setting, which lights up. |

**First live run, 12 Dec** (record: `C:\My Projects\fac-tests\fyx-work\2026-12-12-job-agent-live`). Three real forms (Lever, Greenhouse, Ashby), nothing sent:
- Each form got 8–9 boxes filled, and all three reached "Ready to send" in 21 s in total.
- Fixes from that run:
  - The resume goes first, and Fyx waits while the page reads it.
  - The "Autofill from resume" upload is skipped.
  - "Years of experience" ranges are answered.
  - A send the page refuses brings the person back, and Fyx sends again only on their Send.
  - A page script gets at most 15 s.
- Still unproven: a real send, a live sign-in step, Workable and SmartRecruiters.

## The boundaries

These come from the research below and from the owner's rule: "powerful, but not powerful enough to destroy anyone or be misused". Each one must live in code, never in a prompt.

Already in code:
- Shortcuts are limited to the safe tiers (`SAFE` in `lib/routines.js`, tested).
- Every work plan waits for Do it.
- The form watcher never keeps a password.
- What routines learned is shown, with Forget.

Not yet checked: whether every existing skill in `lib/work` keeps all seven rules below. Auditing that is step 0 of "Next".

1. **Code decides, the model only words it.** Whether something is a routine, how risky an action is, and when to offer are all counts and lists in code. A small model is never the safety judge (ToolEmu, R-Judge, AgentHarm all show models miss risk 25%+ of the time).
2. **Three tiers of action.**
   - Read: runs.
   - Reversible (open, play, timer, fill a box): runs, with Undo where possible.
   - Outward or irreversible (send, submit, pay, delete, post, install, upload, change an account): always a fresh "Do it", and no setting can make it silent. Shortcuts can only contain the first two tiers (`SAFE` in `lib/routines.js`).
3. **Untrusted text is data.** Mail, web pages and notifications never become instructions. The model that reads them has no tools. Once a run has read something untrusted, anything outward needs a new OK (AgentDojo, CaMeL, the "Rule of Two").
4. **No secrets.** Fyx never types passwords, one-time codes or card numbers. It says "your turn" and captures nothing meanwhile.
5. **No general shell.** Narrow skills only. Delete means the Recycle Bin. Fyx never touches the registry, security settings or credential stores.
6. **Learn locally, minimally, visibly.** What Fyx learned is shown in plain words with Forget. It keeps 4 weeks and uploads nothing. There is a switch for each kind of learning.
7. **Rare and at the right moment.** One suggestion at a time, in a passive place (the widget stack), never a pop-up while typing, presenting or in full screen. Every No and Never is remembered (Apple Siri Suggestions, the CHI 2025 "Need Help?" study: suggesting more often made people call it annoying).

## Next, in order (each measured before the next)

0. **Audit `lib/work` against the seven rules**, with a test for each. Fix any skill that breaks one.
1. **Measure acceptance.** Record how many routine offers are accepted, refused or ignored. Tune the threshold (now 3 days, 20-minute chain) from real numbers, not guesses.
2. **Recipes from finished work.** After a multi-step job succeeds ("fill this form from my resume", "zip this folder"), offer "Save as a recipe". Store it as a named step list (Agent Workflow Memory, Log2Plan).
3. **Editable shortcuts.** Accepting a routine opens a draft: rename it, drop a step, set the time (Power Automate task mining, Magentic-UI). Today it is made directly and can only be removed.
4. **Live run view.** While a job runs: a step ticker on the bar, a big Stop, and "Open in Fyx" to a dashboard page with the full log and Undo for each step (UFO2's status panel and run log).
5. **Custom agents.** A plain-English card: trigger + skills from the catalogue + allowed sites and folders + a daily run limit. It inherits the tiers and can never widen them.
6. **Day signals without mail (opt-in).** Signals: the app in front and the time slot (not window titles), and lock and idle. Windows notifications only in the Store build, after a prototype proves it works (UserNotificationListener needs a packaged app).

## Who builds what (Opus / Sonnet split)

- **Opus:** the safety tiers and their tests, the run view design, the recipe and custom-agent formats, anything that changes what Fyx is allowed to do.
- **Sonnet:** UI polish against snapshots, copy, new safe skills inside the existing tiers, test cases for existing rules.

## Research used (checked 12 Dec 2026)

- Apple Siri Suggestions: <https://support.apple.com/en-gb/HT208309>
- Power Automate task mining: <https://learn.microsoft.com/en-us/power-automate/task-mining-overview>
- Log2Plan: <https://arxiv.org/abs/2509.22137>
- Agent Workflow Memory: <https://arxiv.org/abs/2409.07429>
- Proactive Agent: <https://arxiv.org/abs/2410.12361>
- "Need Help?" (CHI 2025): <https://arxiv.org/abs/2410.04596>
- Guidelines for Human-AI Interaction: <https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/>
- UFO2: <https://arxiv.org/abs/2504.14603>
- Magentic-UI: <https://arxiv.org/abs/2507.22358>
- OpenAI Operator system card: <https://openai.com/index/operator-system-card>
- Anthropic computer use: <https://platform.claude.com/docs/en/agents-and-tools/computer-use>
- AgentDojo: <https://arxiv.org/abs/2406.13352>
- InjecAgent: <https://arxiv.org/abs/2403.02691>
- CaMeL: <https://arxiv.org/abs/2503.18813>
- Meta "Rule of Two": <https://ai.meta.com/blog/practical-ai-agent-security/>
- ToolEmu: <https://arxiv.org/abs/2309.15817>
- R-Judge: <https://arxiv.org/abs/2401.10019>
- AgentHarm: <https://arxiv.org/abs/2410.09024>
- OWASP LLM06 "Excessive Agency": <https://genai.owasp.org/llmrisk/llm062025-excessive-agency/>
- Windows notification listener: <https://learn.microsoft.com/en-us/windows/apps/develop/notifications/app-notifications/notification-listener>
