# What developers ask coding agents, and how agents are customised in VS Code

Checked 7 Nov 2026 against primary sources (VS Code docs updated 4 Nov 2026, agentskills.io, agents.md, Anthropic and arXiv data). Anything not verified is marked.

## The pasted claims, checked

| Claim | Verdict | The right fact |
|---|---|---|
| Skills in `.github/skills/<name>/skill.md`, enabled by a setting | Partly | The file is **`SKILL.md`**, with `name` (lowercase, hyphens, ≤64, the folder's name) and `description` (≤1024) in its front matter ([spec](https://agentskills.io/specification)). VS Code reads `.github/skills/` and `~/.copilot/skills/` (and `.claude/skills/`, `.agents/skills/`); a skill runs as `/name`. The `chat.useAgentSkills` setting was needed at 1.108 (Dec 2025); current docs name none. Claude Code: `.claude/skills/<name>/SKILL.md`. |
| "/grillme" by "Matt PCO" | Partly | **Matt Pocock**, [mattpocock/skills](https://github.com/mattpocock/skills), skill **`/grill-me`**: interviews you about a plan in rounds of numbered questions, each with a recommended answer, looks facts up itself, and acts only after you agree. `grill-with-docs` also updates a glossary and decision records. |
| "The Kaparthy Method" | Partly (ideas real, name wrong) | Karpathy's post of 26 Jan 2026: models make wrong assumptions, overcomplicate, change unrelated code; "give it success criteria and watch it go". The four rules (think first, simplicity, surgical changes, loop until verified) are a CLAUDE.md by Forrest Chang derived from it (multica-ai/andrej-karpathy-skills). The post itself could not be opened; quotes via the repo. |
| `.github/agents/agents.md` as the shared repo agent file | Wrong | The shared file is **`AGENTS.md` at the repo root** (nested ones allowed, the closest wins; [agents.md](https://agents.md)). `.github/agents/*.agent.md` are VS Code **custom agents** (tools, model, handoffs). Also: `.github/copilot-instructions.md`, `.github/instructions/*.instructions.md` (with `applyTo`), `.github/prompts/*.prompt.md`, Cursor `.cursor/rules/*.mdc`, Cline `.clinerules/`. |
| "Chat Customizations" UI with "Generate an Agent" | Partly | The **Agent Customizations** editor (`Chat: Open Customizations`) has New Agent; `/create-agent <description>` (1.110) generates one. No "Generate an Agent" button was found. |
| AI Toolkit "Agent Builder" / "Create in Code with Full Control" | Partly, outdated | Now **Foundry Toolkit** (Apr 2026); it builds Microsoft Foundry agents for apps, not coding agents in VS Code chat. |
| `#codebase`, `@workspace`, `#problems` | Partly | Tools are now grouped (`#search/codebase`, `#read/problems`, `#browser`, `#agent`); `@workspace` and all `@` participants are deprecated. |
| Browser tools in agent mode | Correct | Generally available since 1 Jul 2026 (open, read, screenshot, click, type, Playwright code). |
| Subagents (`runSubagent`) | Partly | In the Local harness; the Copilot harness has its own `task` tool. |
| Steering and queueing | Correct | Add to Queue, Steer with Message, Stop and Send (`chat.requestQueuing.defaultAction`). |
| Plan agent | Correct | `/plan`, read-only planning, "Start Implementation" hands over. |
| LM Tools API, Chat Participant API, MCP | Partly | `vscode.lm.registerTool` is right; the **Chat Participant API is deprecated** (Microsoft recommends skills plus an MCP server). |

VS Code now runs agents through harnesses (Copilot SDK by default, Local, Claude Agent SDK, Codex experimental); much 2025 advice describes the Local one.

## What developers really ask, most common first

Data: "Programming by Chat" (arXiv 2604.00436, 74,998 messages from 11,579 Cursor and Copilot sessions) [PbC]; Anthropic's study of ~400k Claude Code sessions (Oct 2025 to Apr 2026) [CC]; Stack Overflow Developer Survey 2025 [SO].

1. **Change something that works** ("make the table sortable"): 24.8% of messages; new code from nothing only 5.9% [PbC]; building 25% of sessions [CC].
2. **Fix an error or wrong behaviour** (a symptom in words 14.8%, a pasted log 8.8%): 24.0% of messages [PbC]; 26% of sessions [CC].
3. **Explain or plan**: 19.2% of messages [PbC]; people make ~70% of the "what" decisions, the agent ~80% of the "how" [CC].
4. **Run things** (dev server, install, git, deploy): 10.5% of messages [PbC]; 17% of sessions and growing (14% to 21%) [CC].
5. **UI and web screens**: the top task in Anthropic's April 2025 data (12%); JS/TS 31% and HTML/CSS 28% of queries.
6. **Docs and progress notes**: 6.9% of messages [PbC].
7. **Correcting the agent and adding context**: corrections 7.2%, added information 8.5%, rules 6.1%, "continue" 5.5% [PbC].
8. **Tests, review, data**: checking work only 4.0% of messages [PbC].

Quality signals: 66% say AI answers are "almost right, but not quite" [SO]; 59% of agent-written code reaches a commit and users push back in half the turns (SWE-chat, arXiv 2604.20779). Most relevant to full-stack building: changing, fixing by symptom, running the toolchain, and UI.

Most-starred skill repos (7 Nov 2026): mattpocock/skills, obra/superpowers (brainstorm, plan, TDD, review), multica-ai/andrej-karpathy-skills, anthropics/skills, awesome-cursorrules, github/awesome-copilot.

## Ideas for FreeAgentCoder from this

1. Read every standard skill folder (`.github/skills`, `.agents/skills`, `~/.copilot/skills`, `.cursor/skills`, alongside `.freeagentcoder/skills` and `.claude/skills`), check names against the spec, respect `disable-model-invocation` and `user-invocable`.
2. Read more than one instructions file: nested AGENTS.md (closest wins), `.github/instructions/*.instructions.md` with `applyTo`, `.cursor/rules/*.mdc`, `.clinerules/`.
3. A "grill me" step before big builds: numbered questions with a recommended default each, facts looked up in the code, answers fed into plan mode.
4. Loop until it works, with proof: reproduce (a test or a browser step), fix, re-run until it passes, show the proof.
5. A described symptom turned into a browser reproduction.
6. A check for edits outside the task before finishing.
7. One-line toolchain jobs (run, install, commit, deploy).

Not verified: the X posts directly, JetBrains 2025 per-task figures, the "Generate an Agent" label, the grill-me install count.
